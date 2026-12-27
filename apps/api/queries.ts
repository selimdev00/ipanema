import { Resource } from './rest.ts'
import { Inject, Injectable, Module, Controller, UseGuards, Post, HttpCode } from '@nestjs/common'
import { z } from 'zod'
import { requireThat as check } from '../../packages/domain/pricing.ts'
import { Access, Current, type Scope } from './access.ts'
import { PlatformModule, SQL, type Database } from './platform.ts'
import { CalendarCache } from './platform.ts'
import { calendarDate } from '../../packages/contracts/index.ts'
import { destinations } from '../../packages/domain/hooks.ts'
import { enabled } from '../../packages/domain/policy.ts'
import { reserve, dayPlus } from './bookings.ts'
@Injectable()
class Queries {
  constructor(
    @Inject(SQL) private readonly db: Database,
    @Inject(CalendarCache) private readonly cache: CalendarCache,
  ) {}
  async booking({ biz, p, staff, actor }: Scope) {
    const db = this.db
    const id = z.uuid().parse(p.id)
    const [row] =
      await db`select * from bookings where biz=${biz} and id=${id} and (${staff} or phone=${actor!})`
    check(row, 'Бронь не найдена', 404)
    return row
  }
  async calendar({ biz, p, staff, actor }: Scope) {
    const db = this.db
    const date = calendarDate.parse(p.date)
    if (p.public === false) check(staff, 'Войдите в кабинет администратора', actor ? 403 : 401)
    const privateView = !z.boolean().optional().parse(p.public) && staff
    const [{ hall_revision, ...business }] =
      await db`select id,name,zone,currency,policy-'limits' as policy,hall_revision from businesses where id=${biz}`
    const load = async () =>
      db`select * from halls where biz=${biz} and not archived order by name,id`
    const halls = privateView
      ? await load()
      : await this.cache.halls('halls:' + biz + ':' + hall_revision, load)
    const fields = privateView ? db`*` : db`hall,starts,ends`
    const bookings =
      await db`select ${fields} from bookings where biz=${biz} and starts>=${date}::date::timestamp at time zone ${business.zone} and starts<${dayPlus(date, 1)}::date::timestamp at time zone ${business.zone} and status!='cancelled'`
    return {
      business,
      halls,
      bookings,
      ...(privateView
        ? {
            archivedHalls:
              await db`select id,name,site from halls where biz=${biz} and archived order by name,id`,
          }
        : {}),
      sites: await db`select * from sites where biz=${biz} order by name`,
    }
  }

  preview({ biz, actor, staff, p }: Scope) {
    return this.db.begin((t) => reserve(t, biz, actor ?? '', staff, p, true))
  }
  async details({ biz, p }: Scope) {
    const db = this.db
    const [settings] =
      await db`select secret,enabled,zone,currency,policy from businesses where id=${biz}`
    const offset = z
      .int()
      .min(0)
      .max(2147483647)
      .parse(p.offset ?? 0)
    const failed = z.boolean().parse(p.failed ?? false)
    const events = settings.policy.flags.hooks
      ? await db`select * from events where biz=${biz} ${failed ? db`and exhausted and delivered is null` : db``} order by created desc,id desc limit 31 offset ${offset}`
      : []
    return {
      settings,
      targets: [...destinations.keys()],
      subscriptions: settings.policy.flags.hooks
        ? await db`select * from subscriptions where biz=${biz} order by name`
        : [],
      promos: !settings.policy.flags.discounts
        ? []
        : await db`select id,biz,code,discount,until::text from promos where biz=${biz} order by until desc,code`,
      events: events.slice(0, 30),
      moreEvents: events.length > 30,
      refunds: !settings.policy.flags.payments
        ? []
        : await db`select * from bookings where biz=${biz} and status='cancelled' and payment='paid'`,
    }
  }

  async report({ biz, p, policy }: Scope) {
    const db = this.db
    enabled(policy, 'analytics')
    const from = calendarDate.parse(p.from),
      to = calendarDate.parse(p.to)
    check(
      to >= from && Date.parse(to) - Date.parse(from) <= 365 * 86400000,
      'Выберите период до года',
    )
    return db`with period as(select ${from}::date::timestamp at time zone zone a,(${to}::date+1)::timestamp at time zone zone b from businesses where id=${biz})
select h.id,h.name,h.site,
(select coalesce(sum(amount),0) from ledger l where l.biz=h.biz and l.hall=h.id and l.recorded>=a and l.recorded<b) revenue,
(select coalesce(sum(extract(epoch from least(ends,b)-greatest(starts,a))/60),0) from bookings where hall=h.id and status!='cancelled' and starts<b and ends>a) used,
case when h.archived then 0 else (select count(*) from generate_series(${from}::date::timestamp,${to}::date::timestamp,'1 day') d where h.config->'days' @> to_jsonb(extract(dow from d)::int))*((h.config->>'close')::int-(h.config->>'open')::int) end available
from halls h cross join period where h.biz=${biz} order by name`
  }
}
@Controller('api/v1')
@UseGuards(Access)
class QueriesController {
  constructor(@Inject(Queries) private readonly service: Queries) {}
  @Post('calendar') @HttpCode(200) calendar(@Current() scope: Scope) {
    return this.service.calendar(scope)
  }
  @Post('preview') @HttpCode(200) preview(@Current() scope: Scope) {
    return this.service.preview(scope)
  }
  @Post('details') @HttpCode(200) details(@Current() scope: Scope) {
    return this.service.details(scope)
  }
  @Post('report') @HttpCode(200) report(@Current() scope: Scope) {
    return this.service.report(scope)
  }
}
@Controller('api/v2')
@UseGuards(Access)
class ReadResources {
  constructor(@Inject(Queries) private readonly service: Queries) {}
  @Resource('booking') booking(@Current() scope: Scope) {
    return this.service.booking(scope)
  }
  @Resource('calendar') calendar(@Current() scope: Scope) {
    return this.service.calendar(scope)
  }
  @Resource('preview') preview(@Current() scope: Scope) {
    return this.service.preview(scope)
  }
  @Resource('details') details(@Current() scope: Scope) {
    return this.service.details(scope)
  }
  @Resource('report') report(@Current() scope: Scope) {
    return this.service.report(scope)
  }
}
@Module({
  imports: [PlatformModule],
  controllers: [QueriesController, ReadResources],
  providers: [Access, Queries],
})
export class QueriesModule {}
