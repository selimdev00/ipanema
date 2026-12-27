import { destinations, subscription } from '../../packages/domain/hooks.ts'
import { settings as policySchema, enabled } from '../../packages/domain/policy.ts'
import { streams } from './stream.ts'
import Fastify from 'fastify'
import cookie from '@fastify/cookie'
import { z } from 'zod'
import { Redis } from 'ioredis'
import { Counter, Histogram, Gauge, register, collectDefaultMetrics } from 'prom-client'
import { db, type Tx } from '../../packages/database/db.ts'
import { admin, phone } from '../../packages/contracts/index.ts'
import { validate, requireThat as check } from '../../packages/domain/pricing.ts'
import { reserve, modify, dayPlus } from './bookings.ts'
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { hostname } from 'node:os'
if (process.env.DEMO !== '1') throw Error('Demo only')
const app = Fastify({ bodyLimit: 65536 })
await app.register(cookie)
const redis = new Redis(process.env.REDIS_URL!, { enableOfflineQueue: false, commandTimeout: 400 })
streams(app, redis)
redis.on('error', () => {})
collectDefaultMetrics()
const count = new Counter({ name: 'ipa_requests', help: 'Requests', labelNames: ['code', 'route'] })
const latency = new Histogram({
  name: 'ipa_latency_seconds',
  help: 'API latency',
  buckets: [0.01, 0.05, 0.1, 0.25, 0.5, 1, 2, 5],
})
const hits = new Counter({ name: 'ipa_cache_hits', help: 'Cache hits' })
const acquisition = new Histogram({ name: 'ipa_pool_seconds', help: 'Transaction start latency' })
new Gauge({
  name: 'ipa_state',
  help: 'Operational totals',
  labelNames: ['metric'],
  async collect() {
    const [r] =
      await db`select (select count(*) from bookings where status!='cancelled') active,count(*) filter(where delivered is null) pending,coalesce(max(extract(epoch from now()-created)) filter(where delivered is null),0) oldest,sum(attempts) retries,count(*) filter(where exhausted) failed,(select count(*) from pg_stat_activity where datname=current_database()) connections from events`
    for (const [metric, n] of Object.entries(r)) this.set({ metric }, Number(n))
  },
})
app.get('/metrics', async (_, r) => r.type(register.contentType).send(await register.metrics()))
app.get('/health', async () => {
  await db`select 1`
  return { instance: hostname() }
})
app.addHook('onResponse', async (req, r) => {
  count.inc({ route: req.routeOptions.url || 'other', code: r.statusCode })
  latency.observe(r.elapsedTime / 1000)
})
app.setErrorHandler((e: Error & { code?: string; statusCode?: number }, _, r) => {
  const conflict = e.code === '23P01' || e.code === '23505'
  const status = conflict
    ? 409
    : e instanceof z.ZodError || e.code === '23503'
      ? 400
      : e.statusCode || 500
  if (status >= 500) console.error(e.code, e.message)
  r.code(status).send({
    error: conflict
      ? 'Интервал уже занят'
      : e.statusCode
        ? e.message
        : status === 400
          ? 'Проверьте поля'
          : 'Ошибка сервера',
  })
})
const api = '/api/v1/'
app.post(api + ':op', async (req, r) => {
  const op = (req.params as { op: string }).op as string
  const p = z.record(z.string(), z.any()).parse(req.body)
  check(req.headers['content-type']?.startsWith('application/json'), 'JSON only')
  r.header('X-Instance', hostname())
  const sid = z.uuid().safeParse(req.cookies.sid).data
  const [session] = sid
    ? await db`select phone from sessions where id=${sid} and expires>now()`
    : []
  const actor = session?.phone as string
  const scoped = !['login', 'logout', 'me', 'mine', 'create'].includes(op)
  const tenant = scoped ? z.uuid().parse(p.biz) : null
  const [company] = tenant ? await db`select policy from businesses where id=${tenant}` : []
  if (tenant) check(company, 'Компания не найдена', 404)
  const policy = company?.policy
  const limit = op === 'login' ? 30 : Number(policy?.limits[op] ?? 600)
  const key =
    'rate:' +
    (tenant ?? 'global') +
    ':' +
    op +
    ':' +
    (actor || req.headers['x-real-ip'] || req.ip) +
    ':' +
    Math.floor(Date.now() / 60000)
  const n = await redis
    .multi()
    .incr(key)
    .expire(key, 65)
    .exec()
    .catch(() => null)
  check(Number(n?.[0][1] ?? 0) <= limit, 'Слишком много запросов', 429)
  if (op === 'login') {
    check(p.code === '0000', 'Неверный код', 401)
    const who = phone.parse(p.phone)
    await db`insert into users values(${who}) on conflict do nothing`
    const [s] = await db`insert into sessions(phone) values(${who}) returning id`
    r.setCookie('sid', s.id, { httpOnly: true, sameSite: 'strict', path: '/' })
    return { ok: true }
  }
  if (op === 'logout') {
    if (sid) await db`delete from sessions where id=${sid}`
    r.clearCookie('sid', { path: '/' })
    return { ok: true }
  }
  if (op === 'me')
    return {
      phone: actor,
      businesses: actor
        ? await db`select b.id,b.name from memberships m join businesses b on m.biz=b.id where phone=${actor} order by b.name`
        : [],
    }
  if (op === 'mine' && actor)
    return db`select k.*,h.name,b.name company,b.zone,b.currency,(b.policy->>'cancelHours')::int as "cancelHours",s.name site from bookings k join halls h on h.id=k.hall join sites s on s.id=h.site join businesses b on b.id=k.biz where k.phone=${actor} order by (k.starts>=now()) desc,k.starts offset ${z
      .number()
      .int()
      .nonnegative()
      .parse(p.offset ?? 0)} limit 50`
  const biz = op === 'create' ? null : z.uuid().parse(p.biz)
  const external = op === 'incoming'
  const staff = !!(
    actor &&
    biz &&
    !external &&
    (await db`select 1 from memberships where phone=${actor} and biz=${biz}`).length
  )
  if (op === 'calendar') {
    const date = z.iso.date().parse(p.date)
    const privateView = staff && !p.public
    const [business] =
      await db`select id,name,zone,currency,policy-'limits' as policy from businesses where id=${biz}`
    check(business, 'Компания не найдена', 404)
    let halls
    const cacheKey = 'halls:' + biz
    const cached = !privateView && (await redis.get(cacheKey).catch(() => null))
    if (cached) {
      halls = JSON.parse(cached)
      hits.inc()
    } else {
      halls = await db`select * from halls where biz=${biz} order by name`
      if (!privateView) await redis.set(cacheKey, JSON.stringify(halls), 'EX', 30).catch(() => {})
    }
    const fields = privateView ? db`*` : db`hall,starts,ends`
    const bookings =
      await db`select ${fields} from bookings where biz=${biz} and starts>=${date}::date::timestamp at time zone ${business.zone} and starts<${dayPlus(date, 1)}::date::timestamp at time zone ${business.zone} and status!='cancelled'`
    return {
      business,
      halls,
      bookings,
      sites: await db`select * from sites where biz=${biz} order by name`,
    }
  }
  if (op === 'preview') return db.begin((t) => reserve(t, biz!, actor, staff, p, true))
  if (op === 'details' && staff) {
    const [settings] =
      await db`select secret,enabled,zone,currency,policy from businesses where id=${biz}`
    return {
      settings,
      targets: [...destinations.keys()],
      subscriptions: policy.flags.hooks
        ? await db`select * from subscriptions where biz=${biz} order by name`
        : [],
      promos: !policy.flags.discounts
        ? []
        : await db`select *,until::text from promos where biz=${biz}`,
      events: !policy.flags.hooks
        ? []
        : await db`select * from events where biz=${biz} order by created desc limit 30`,
      refunds: !policy.flags.payments
        ? []
        : await db`select * from bookings where biz=${biz} and status='cancelled' and payment='paid'`,
    }
  }
  if (op === 'report' && staff) {
    enabled(policy, 'analytics')
    const from = z.iso.date().parse(p.from),
      to = z.iso.date().parse(p.to)
    check(to >= from && dayPlus(from, 365) >= to, 'Выберите период до года')
    return db`with period as(select ${from}::date::timestamp at time zone zone a,(${to}::date+1)::timestamp at time zone zone b from businesses where id=${biz})
select h.id,h.name,h.site,
(select coalesce(sum(amount),0) from ledger l join bookings k on k.id=l.booking where k.hall=h.id and l.recorded>=a and l.recorded<b) revenue,
(select coalesce(sum(extract(epoch from least(ends,b)-greatest(starts,a))/60),0) from bookings where hall=h.id and status!='cancelled' and starts<b and ends>a) used,
(select count(*) from generate_series(${from}::date::timestamp,${to}::date::timestamp,'1 day') d where h.config->'days' @> to_jsonb(extract(dow from d)::int))*((h.config->>'close')::int-(h.config->>'open')::int) available
from halls h cross join period where h.biz=${biz} order by name`
  }
  if (external) {
    enabled(policy, 'hooks')
    check(req.headers.authorization?.startsWith('Bearer '), 'Ключ отклонён', 401)
    check(
      (
        await db`select 1 from businesses where id=${biz} and secret::text=${req.headers.authorization?.slice(7) ?? ''} and enabled`
      ).length,
      'Ключ отклонён',
      401,
    )
  } else check(actor, 'Войдите по телефону', 401)
  const idem = z.string().min(1).max(128).parse(req.headers['idempotency-key'])
  const owner = (external ? 'partner:' + biz : actor) + ':' + op
  const hash = createHash('sha256').update(JSON.stringify(p)).digest('hex')
  const stop = acquisition.startTimer()
  const answer = await db.begin(async (t) => {
    stop()
    const created =
      await t`insert into requests(actor,key,payload) values(${owner},${idem},${hash}) on conflict do nothing returning key`
    if (!created.length) {
      const [old] = await t`select * from requests where actor=${owner} and key=${idem}`
      check(old.payload === hash, 'Ключ уже использован', 409)
      return old.result
    }
    const result = await write(t)
    await t`update requests set result=${t.json(result as Parameters<typeof t.json>[0])} where actor=${owner} and key=${idem}`
    await t`insert into audit(actor,action,biz) values(${owner},${op + ':' + (p.action ?? '')},${biz})`
    return result
  })
  if (biz) {
    await redis
      .multi()
      .del('halls:' + biz)
      .publish('calendar', biz)
      .exec()
      .catch(() => null)
  }
  return answer
  async function write(t: Tx): Promise<unknown> {
    if (op === 'create') {
      const name = z.string().trim().min(1).max(80).parse(p.name)
      const [row] = await t`insert into businesses(name) values(${name}) returning id`
      await t`insert into memberships values(${row.id},${actor})`
      await t`insert into sites(biz,name) values(${row.id},'Основная')`
      await t`insert into subscriptions(biz) values(${row.id})`
      return row
    }
    if (op === 'book') return reserve(t, biz!, actor, staff, p, false)
    if (op === 'change' || external) return modify(t, biz!, actor, staff, p, external)
    if (staff && op === 'subscription') {
      enabled(policy, 'hooks')
      return subscription(t, biz!, p)
    }
    if (staff && op === 'policy') {
      const a = policySchema.parse(p)
      const [existing] = await t`select zone,currency from businesses where id=${biz} for update`
      if (existing.zone !== a.zone || existing.currency !== a.currency)
        check(
          !(await t`select 1 from bookings where biz=${biz} limit 1`).length,
          'После первой брони валюта и часовой пояс фиксируются',
          409,
        )
      await t`update businesses set zone=${a.zone},currency=${a.currency},policy=${t.json(a.policy)} where id=${biz}`
      return { ok: true }
    }
    check(staff && op === 'admin', 'Нет доступа', 403)
    const a = admin.parse(p)
    if (a.action === 'site') enabled(policy, 'locations')
    if (a.action === 'promo') enabled(policy, 'discounts')
    if (a.action === 'retry' || a.action === 'hooks') enabled(policy, 'hooks')
    if (a.action === 'hall' && !policy.flags.locations) {
      const [site] = a.id
        ? await t`select site as id from halls where id=${a.id} and biz=${biz}`
        : await t`select id from sites where biz=${biz} order by name limit 1`
      a.site = site?.id
    }
    if (a.action === 'site') await t`insert into sites(biz,name) values(${biz},${a.name})`
    if (a.action === 'hall') {
      validate(a.config)
      if (a.id) {
        const rows =
          await t`update halls set site=${a.site},name=${a.name},config=${t.json(a.config)} where biz=${biz} and id=${a.id} returning id`
        check(rows.length, 'Зал не найден', 404)
      } else
        await t`insert into halls(biz,site,name,config) values(${biz},${a.site},${a.name},${t.json(a.config)})`
      await redis.del('halls:' + biz).catch(() => {})
    }
    if (a.action === 'promo')
      await t`insert into promos values(${biz},${a.code.toUpperCase()},${t.json(a.discount)},${a.until}) on conflict(biz,code) do update set discount=excluded.discount,until=excluded.until`
    if (a.action === 'hooks') await t`update businesses set enabled=${a.enabled} where id=${biz}`
    if (a.action === 'retry')
      await t`update events set published=null,delivered=null,exhausted=false,next_try=now(),attempts=0,error=null where biz=${biz} and id=${a.id}`
    return { ok: true }
  }
})
app.get('/*', async (req, r) => {
  const path = req.url.split('?')[0]
  if (/^\/assets\/[\w.-]+\.(js|css)$/.test(path))
    return r
      .type(path.endsWith('.js') ? 'application/javascript' : 'text/css')
      .send(await readFile('dist' + path))
  return r.type('text/html').send(await readFile('dist/index.html'))
})
await app.listen({ host: '0.0.0.0', port: 3000 })
