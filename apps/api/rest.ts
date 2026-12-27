import {
  applyDecorators,
  HttpCode,
  RequestMapping,
  RequestMethod,
  SetMetadata,
} from '@nestjs/common'
import type { FastifyRequest } from 'fastify'
import { z } from 'zod'
import { routes, type Endpoint } from '../../packages/contracts/http.ts'
import { requireThat as check } from '../../packages/domain/pricing.ts'

const key = Symbol('resource')
export function Resource(name: Endpoint) {
  const [method, path, , status] = routes[name]
  return applyDecorators(
    RequestMapping({ method: RequestMethod[method], path }),
    HttpCode(status),
    SetMetadata(key, name),
  )
}

const fields = z.record(z.string(), z.unknown())
function json(req: FastifyRequest) {
  check(
    req.headers['content-type']?.split(';')[0].trim().toLowerCase() === 'application/json',
    'JSON only',
  )
  return fields.parse(req.body)
}
const query = {
  calendar: z.strictObject({
    date: z.string(),
    public: z
      .enum(['true', 'false'])
      .transform((v) => v === 'true')
      .optional(),
  }),
  details: z.strictObject({
    offset: z
      .string()
      .regex(/^\d+$/)
      .transform(Number)
      .pipe(z.int().min(0).max(2147483647))
      .optional(),
    failed: z
      .enum(['true', 'false'])
      .transform((v) => v === 'true')
      .optional(),
  }),
  report: z.strictObject({ from: z.string(), to: z.string() }),
  mine: z.strictObject({ offset: z.string().regex(/^\d+$/).transform(Number).optional() }),
  cancel: z.strictObject({ scope: z.enum(['single', 'remaining']).optional() }),
}
export function requestData(
  req: FastifyRequest,
  handler: object,
): { op: string; p: Record<string, unknown> } {
  const name = Reflect.getMetadata(key, handler) as Endpoint | undefined
  if (!name) return { op: req.routeOptions.url!.split('/').at(-1)!, p: json(req) }
  const [method, path, op, , action] = routes[name]
  const params = fields.parse(req.params)
  const q =
    name === 'details' ||
    name === 'calendar' ||
    name === 'report' ||
    name === 'mine' ||
    name === 'cancel'
      ? query[name].parse(req.query)
      : z.strictObject({}).parse(req.query)
  const noBody = method === 'GET' || method === 'DELETE'
  const empty = name === 'payment' || name === 'refund' || name === 'retry'
  if (noBody) check(req.body === undefined, 'Тело запроса не допускается')
  const body = noBody || (empty && req.body === undefined) ? {} : json(req)
  if (empty) z.strictObject({}).parse(body)
  // Neither JSON nor query parameters can override identity or command selection.
  for (const field of ['biz', 'id', 'action'])
    check(
      !(field in body) || (field === 'id' && name === 'preview'),
      'Идентификаторы задаются в URL',
    )
  const p: Record<string, unknown> = { ...body, ...q }
  if (path.includes(':biz')) p.biz = z.uuid().parse(params.biz)
  if (path.includes(':id')) p.id = z.uuid().parse(params.id)
  if (action) p.action = action
  if (name === 'cancel') {
    p.action = p.scope === 'remaining' ? 'remaining' : 'cancel'
    delete p.scope
  }
  if (name === 'status') {
    p.action = z.strictObject({ status: z.enum(['arrived', 'confirmed']) }).parse(body).status
    delete p.status
  }
  if (name === 'incoming') {
    const event = z
      .strictObject({ bookingId: z.uuid(), status: z.enum(['arrived', 'confirmed', 'cancelled']) })
      .parse(body)
    return {
      op,
      p: {
        biz: p.biz,
        id: event.bookingId,
        action: event.status === 'cancelled' ? 'cancel' : event.status,
      },
    }
  }
  return { op, p }
}
