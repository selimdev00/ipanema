import {
  Injectable,
  Inject,
  createParamDecorator,
  type ExecutionContext,
  type CanActivate,
} from '@nestjs/common'
import type { FastifyRequest, FastifyReply } from 'fastify'
import { hostname } from 'node:os'
import { z } from 'zod'
import { SQL, CalendarCache, type Database } from './platform.ts'
import { requireThat as check } from '../../packages/domain/pricing.ts'
import type { Policy } from '../../packages/domain/policy.ts'
export type Scope = {
  actor?: string
  sid?: string
  op: string
  p: Record<string, unknown>
  biz: string
  staff: boolean
  policy: Policy
  headers: FastifyRequest['headers']
}
type Request = FastifyRequest & { scope: Scope }
export const Current = createParamDecorator(
  (_: unknown, context: ExecutionContext) => context.switchToHttp().getRequest<Request>().scope,
)
@Injectable()
export class Access implements CanActivate {
  constructor(
    @Inject(SQL) private readonly db: Database,
    @Inject(CalendarCache) private readonly cache: CalendarCache,
  ) {}
  async canActivate(ctx: ExecutionContext) {
    const http = ctx.switchToHttp(),
      req = http.getRequest<Request>()
    http
      .getResponse<FastifyReply>()
      .header('X-Instance', hostname())
      .header('Cache-Control', 'no-store')
    const op = req.routeOptions.url!.split('/').at(-1)!
    check(
      req.headers['content-type']?.split(';')[0].trim().toLowerCase() === 'application/json',
      'JSON only',
    )
    const p = z.record(z.string(), z.unknown()).parse(req.body)
    const sid = z.uuid().safeParse(req.cookies.sid).data
    const db = this.db
    const [session] = sid
      ? await db`select phone from sessions where id=${sid} and expires>now()`
      : []
    const actor = session?.phone
    const scoped = !['login', 'logout', 'me', 'mine', 'create'].includes(op)
    const biz = scoped ? z.uuid().toLowerCase().parse(p.biz) : ''
    const [company] = biz
      ? await db`select policy,exists(select 1 from memberships where biz=${biz} and phone=${actor ?? null}) staff from businesses where id=${biz}`
      : []
    if (biz) check(company, 'Компания не найдена', 404)
    const policy = company?.policy
    const identity =
      (op !== 'login' && op !== 'incoming' && actor) || req.headers['x-real-ip'] || req.ip
    await this.cache.limit(
      [biz, op, identity].join(':'),
      op === 'login' ? 30 : (policy?.limits[op] ?? 600),
    )
    if (!['login', 'logout', 'me', 'calendar', 'preview', 'incoming'].includes(op))
      check(actor, 'Войдите по телефону', 401)
    const staff = !!company?.staff && op !== 'incoming'
    if (['details', 'report', 'admin', 'policy', 'subscription'].includes(op))
      check(staff, 'Нет доступа', 403)
    req.scope = { actor, sid, op, p, biz, staff, policy, headers: req.headers }
    return true
  }
}
