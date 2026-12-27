import { randomUUID } from 'node:crypto'
import { env } from 'node:process'
import assert from 'node:assert/strict'
const { fetch, AbortSignal, TextDecoder, console } = globalThis
const root = 'http://127.0.0.1:' + Number(env.IPANEMA_PORT ?? 8086) + '/api/v2'
let cookie = ''
async function request(method, path, status = 200, body, key = randomUUID(), authorization) {
  const response = await fetch(root + path, {
    method,
    headers: {
      cookie,
      ...(body === undefined ? {} : { 'content-type': 'application/json' }),
      ...(key ? { 'idempotency-key': key } : {}),
      ...(authorization ? { authorization } : {}),
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(12000),
  })
  assert.equal(response.status, status, method + ' ' + path + ' returned ' + response.status)
  if (path === '/session' && method === 'POST')
    cookie = response.headers.get('set-cookie').split(';')[0]
  if (status === 204) {
    assert.equal(await response.text(), '')
    return
  }
  const data = await response.json()
  if (status === 201 && data.ids?.length === 1)
    assert.equal(response.headers.get('location'), '/api/v2' + path + '/' + data.ids[0])
  return data
}
const get = (path, status) => request('GET', path, status, undefined, null)
const phone = '+76' + Date.now().toString().slice(-9)
const login = (phone) => request('POST', '/session', 201, { phone, code: '0000' })
await get('/me/bookings', 401)
await login(phone)
assert.equal((await get('/session')).phone, phone)
const { id: biz } = await request('POST', '/businesses', 201, { name: 'REST test' })
const org = '/businesses/' + biz
const date = new Date(Date.now() + 15 * 86400000).toISOString().slice(0, 10)
const calendar = org + '/calendar?date=' + date
const bookings = org + '/bookings'
const { settings } = await get(org + '/settings')
const { zone, currency, policy } = settings
await request('PUT', org + '/policy', 200, { zone, currency, policy })
await get(calendar + '&public=no', 400)
await get(calendar + '&biz=' + randomUUID(), 400)
await get('/me/bookings?offset=-1', 400)
const { id: site } = await request('POST', org + '/locations', 201, { name: 'B' })
const room = {
  site,
  name: 'Hall',
  config: { open: 480, close: 1200, days: [0, 1, 2, 3, 4, 5, 6], base: 1000, rules: [] },
}
const { id: hall } = await request('POST', org + '/halls', 201, room)
await request('PUT', org + '/halls/' + hall, 200, { ...room, name: 'Blue' })
assert.equal((await get(calendar)).halls[0].name, 'Blue')
const { id: promoId } = await request('POST', org + '/promotions', 200, {
  code: 'TEN',
  until: date,
  discount: { kind: 'percent', value: 10 },
})
const sub = {
  target: 'mock',
  name: 'test',
  enabled: true,
  timeout: 2000,
  attempts: 2,
  backoff: 1,
  types: ['booking.created'],
}
const { id: subscription } = await request('POST', org + '/subscriptions', 201, sub)
await request('PUT', org + '/subscriptions/' + subscription, 200, { ...sub, enabled: false })
const subscriptionPath = org + '/subscriptions/' + subscription
await request('PATCH', subscriptionPath, 200, { archived: true })
await request('PUT', subscriptionPath, 404, sub)
await request('PATCH', subscriptionPath, 200, { archived: false })
assert.equal(
  (await get(org + '/settings')).subscriptions.find((s) => s.id === subscription).enabled,
  false,
)
await request('PUT', org + '/webhook-settings', 200, { enabled: true })
await request('POST', org + '/events/' + randomUUID() + '/retries', 404)
const slot = { date, hall, start: 600, duration: 60, promo: 'TEN' }
const [quote] = await request('POST', org + '/quotes', 200, slot)
assert.equal(quote.quote.total, 90000)
const payload = { ...slot, prices: [quote.quote.total] }
await request('POST', bookings, 400, payload, null)
for (const field of ['id', 'biz', 'action'])
  await request('POST', bookings, 400, { ...payload, [field]: randomUUID() })
const stream = await fetch(root + org + '/calendar/stream', { signal: AbortSignal.timeout(12000) })
assert.equal(stream.status, 200)
const reader = stream.body.getReader()
await reader.read()
const key = randomUUID()
const {
  ids: [id],
} = await request('POST', bookings, 201, payload, key)
assert.match(new TextDecoder().decode((await reader.read()).value), /data: changed/)
await reader.cancel()
assert.deepEqual((await request('POST', bookings, 201, payload, key)).ids, [id])
await request('POST', bookings, 409, { ...payload, start: 720 }, key)
assert.deepEqual(Object.keys((await get(calendar + '&public=true')).bookings[0]).sort(), [
  'ends',
  'hall',
  'starts',
])
const item = bookings + '/' + id
assert.equal((await get(item)).id, id)
await get('/businesses/22222222-2222-4222-8222-222222222222/bookings/' + id, 404)
await request('PATCH', item, 400, { ...payload, id: randomUUID() })
await request('PATCH', item, 200, { ...payload, start: 720 })
await request('PUT', item + '/status', 400, { status: 'paid' })
await request('PUT', item + '/status', 200, { status: 'arrived' })
assert.equal((await get(item)).status, 'arrived')
await request('PUT', item + '/status', 200, { status: 'confirmed' })
assert.equal((await get(item)).status, 'confirmed')
const hallPath = org + '/halls/' + hall
await request('PATCH', hallPath, 409, { archived: true })
const { id: second } = await request('POST', org + '/halls', 201, { ...room, name: 'Second' })
const changed = { ...payload, hall: second, promo: '', prices: [100000] }
const yesterday = new Date(Date.now() - 86400000).toISOString().slice(0, 10)
const revenue = async () =>
  Object.fromEntries(
    (await get(org + '/reports/summary?from=' + yesterday + '&to=' + date)).map((r) => [
      r.id,
      Number(r.revenue),
    ]),
  )
await request('POST', item + '/payments', 201)
await request('PATCH', item, 409, changed)
await request('POST', item + '/refunds', 201)
await request('PATCH', item, 200, changed)
await request('POST', item + '/payments', 201)
assert.deepEqual(await revenue(), { [hall]: 0, [second]: 100000 })
await request('PATCH', item, 200, { ...changed, hall })
await request('POST', item + '/refunds', 201)
assert.deepEqual(await revenue(), { [hall]: 0, [second]: 0 })
await request('PATCH', item, 200, payload)
await request('POST', item + '/payments', 201)
await request('DELETE', item + '?scope=all', 400)
await request('DELETE', item, 200)
await request('POST', item + '/refunds', 201)
assert.equal((await get('/me/bookings?offset=0'))[0].payment, 'refunded')
assert.equal((await get(org + '/reports/summary?from=' + date + '&to=' + date))[0].used, '0')
const { ids } = await request('POST', bookings, 201, {
  ...payload,
  promo: '',
  count: 3,
  prices: [100000, 100000, 100000],
})
const event = { bookingId: ids[0], status: 'cancelled' }
await request('POST', org + '/webhook-events', 401, event)
const eventKey = randomUUID()
for (let i = 0; i < 2; i++)
  await request('POST', org + '/webhook-events', 200, event, eventKey, 'Bearer ' + settings.secret)
await request('DELETE', bookings + '/' + ids[1] + '?scope=remaining', 200)
assert.ok((await get('/me/bookings')).every((b) => b.status === 'cancelled'))
const branch = org + '/locations/' + site
await request('DELETE', branch, 409)
await request('PUT', branch, 200, { name: 'Main' })
const other = (await get(calendar)).sites.find((s) => s.id !== site)
assert.equal((await get(calendar)).sites.find((s) => s.id === site).name, 'Main')
await request('PUT', hallPath, 409, { ...room, site: other.id })
await request('PUT', org + '/halls/' + second, 409, { ...room, site: other.id })
await request('PATCH', hallPath, 200, { archived: true })
assert.equal((await get(calendar)).archivedHalls[0].id, hall)
assert.ok(!(await get(calendar + '&public=true')).halls.some((h) => h.id === hall))
await request('POST', bookings, 404, payload)
await request('PATCH', hallPath, 200, { archived: false })
assert.ok((await get(calendar)).halls.some((h) => h.id === hall))
await request('DELETE', org + '/locations/' + other.id, 200)
await request('DELETE', org + '/locations/' + other.id, 404)
await request('DELETE', branch, 409)
const promoPath = org + '/promotions/' + promoId
const replacement = { code: 'new', until: date, discount: { kind: 'fixed', value: 100 } }
await request('PUT', promoPath, 200, replacement)
await request('POST', org + '/promotions', 409, replacement)
assert.equal((await get(org + '/settings')).promos[0].code, 'NEW')
await request('DELETE', promoPath, 200)
assert.equal((await get(org + '/settings')).promos.length, 0)
assert.equal((await get(item)).quote.total, 90000)
await request('PUT', promoPath, 404, replacement)
const bulk = await request('POST', bookings, 201, {
  ...changed,
  count: 16,
  prices: Array(16).fill(100000),
})
await request('DELETE', bookings + '/' + bulk.ids[0] + '?scope=remaining', 200)
const { events, moreEvents } = await get(org + '/settings')
assert.equal(moreEvents, true)
assert.equal(events.length, 30)
const next = await get(org + '/settings?offset=30')
assert.ok(next.events.length > 0 && next.events.every((e) => !events.some((f) => e.id === f.id)))
await get(org + '/settings?failed=bad', 400)
assert.ok(
  (await get(org + '/settings?failed=true')).events.every((e) => e.exhausted && !e.delivered),
)
await request('POST', org + '/events/' + events[0].id + '/retries', 202)
await login('+75' + Date.now().toString().slice(-9))
await get(calendar + '&public=false', 403)
await request('PATCH', hallPath, 403, { archived: true })
await request('PATCH', subscriptionPath, 403, { archived: true })
await get(org + '/settings', 403)
await request('PUT', org + '/policy', 403, { zone, currency, policy })
await request('DELETE', branch, 403)
await request('PUT', promoPath, 403, replacement)
await get(item, 404)
await request('DELETE', item, 403)
await request('DELETE', '/session', 204)
await get(calendar + '&public=false', 401)
await get(calendar + '&public=true')
await get('/me/bookings', 401)
console.log('REST v2 session, tenant boundaries, bookings, settings, SSE and CRM passed')
