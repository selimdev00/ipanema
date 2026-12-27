import { Inject, Injectable, Module, Controller, UseGuards, Post, HttpCode } from '@nestjs/common'
import { z } from 'zod'
import { requireThat as check } from '../../packages/domain/pricing.ts'
import { Access, Current, type Scope } from './access.ts'
import { PlatformModule, SQL, type Database } from './platform.ts'
import { createHash } from 'node:crypto'
import { Histogram } from 'prom-client'
import { CalendarCache } from './platform.ts'
import { enabled } from '../../packages/domain/policy.ts'
import { reserve, modify } from './bookings.ts'
import { configure, createBusiness } from './administration.ts'
const acquisition = new Histogram({ name: 'ipa_pool_seconds', help: 'Transaction start latency' })

@Injectable()
class Commands {
  constructor(
    @Inject(SQL) private readonly db: Database,
    @Inject(CalendarCache) private readonly cache: CalendarCache,
  ) {}
  async run({ biz, op, p, actor, staff, headers }: Scope) {
    const external = op === 'incoming'
    const idem = z.string().trim().min(1).max(128).parse(headers['idempotency-key'])
    const owner = (external ? 'partner:' + biz : actor) + ':' + op
    const hash = createHash('sha256').update(JSON.stringify(p)).digest('hex')
    const stop = acquisition.startTimer()
    let changed = false
    const answer = await this.db.begin(async (t) => {
      stop()

      const exclusive = ['policy', 'admin', 'subscription'].includes(op)
      const [company] = biz
        ? await t`select policy,enabled,secret from businesses where id=${biz} ${exclusive ? t`for update` : t`for share`}`
        : []
      if (external) {
        enabled(company.policy, 'hooks')
        check(
          company.enabled && headers.authorization === 'Bearer ' + company.secret,
          'Ключ отклонён',
          401,
        )
      }
      if (staff)
        check(
          (await t`select 1 from memberships where biz=${biz} and phone=${actor!} for share`)
            .length,
          'Нет доступа',
          403,
        )
      const created =
        await t`insert into requests(actor,key,payload) values(${owner},${idem},${hash}) on conflict do nothing returning key`
      if (!created.length) {
        const [old] = await t`select * from requests where actor=${owner} and key=${idem}`
        check(old.payload === hash, 'Ключ уже использован', 409)
        return old.result
      }
      changed = true
      const result = await (op === 'create'
        ? createBusiness(t, actor!, p)
        : op === 'book'
          ? reserve(t, biz, actor!, staff, p, false)
          : op === 'change' || external
            ? modify(t, biz, actor ?? '', staff, p, external)
            : configure(t, biz, company.policy, op, p))
      await t`update requests set result=${t.json(result as Parameters<typeof t.json>[0])} where actor=${owner} and key=${idem}`
      await t`insert into audit(actor,action,biz) values(${owner},${op + ':' + (['admin', 'change', 'incoming'].includes(op) ? p.action : '')},${biz || null})`
      return result
    })

    if (biz && changed) await this.cache.changed(biz)
    return answer
  }
}
@Controller('api/v1')
@UseGuards(Access)
class CommandsController {
  constructor(@Inject(Commands) private readonly service: Commands) {}
  @Post(['create', 'book', 'change', 'incoming', 'admin', 'policy', 'subscription'])
  @HttpCode(200)
  execute(@Current() scope: Scope) {
    return this.service.run(scope)
  }
}
@Module({
  imports: [PlatformModule],
  controllers: [CommandsController],
  providers: [Access, Commands],
})
export class CommandsModule {}
