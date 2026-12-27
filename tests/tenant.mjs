import { env as testEnv } from 'node:process'
import { randomUUID } from 'node:crypto'
import { setTimeout as wait } from 'node:timers/promises'
import assert from 'node:assert/strict'
const { fetch, AbortSignal, TextDecoder, console } = globalThis
const root = `http://127.0.0.1:${Number(testEnv.IPANEMA_PORT ?? 8086)}/api/v1/`
let cookie = '',
  instance = ''
async function call(op, body, status = 200, extra = {}) {
  const r = await fetch(root + op, {
    method: 'POST',
    headers: {
      cookie,
      'content-type': 'application/json',
      'idempotency-key': randomUUID(),
      ...extra,
    },
    body: JSON.stringify(body),
  })
  instance = r.headers.get('x-instance')
  if (op === 'login') cookie = r.headers.get('set-cookie').split(';')[0]
  const value = await r.json()
  assert.equal(r.status, status, op + ' ' + JSON.stringify(value).slice(0, 120))
  return value
}
const owner = '+770' + Date.now().toString().slice(-8)
await call('login', { phone: owner, code: '0000' })
const { id: biz } = await call('create', { name: 'Integration ' + randomUUID().slice(0, 6) })
const date = new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10)
const other = '22222222-2222-4222-8222-222222222222'
await call('details', { biz: other }, 403)
const { settings } = await call('details', { biz })
const policy = {
  ...settings.policy,
  interval: 60,
  repeatWeeks: 2,
  maxCount: 2,
  cancelHours: 168,
  limits: { report: 1 },
  flags: { ...settings.policy.flags, discounts: false },
}
await call('policy', { biz, zone: 'Asia/Ashgabat', currency: 'TMT', policy })
const report = { biz, from: date, to: date }
await call('report', report)
await call('report', report, 429)
const cal = () => call('calendar', { biz, date })
const site = (await cal()).sites[0].id
await call('admin', {
  biz,
  action: 'hall',
  site,
  name: 'Test',
  config: { open: 480, close: 1200, base: 1000, days: [0, 1, 2, 3, 4, 5, 6], rules: [] },
})
const hall = (await cal()).halls[0].id
const sub = {
  biz,
  name: 'retry',
  enabled: true,
  types: ['booking.created'],
  attempts: 3,
  timeout: 2000,
  backoff: 1,
  target: 'mock-retry',
}
await call('subscription', { ...sub, target: 'http://localhost' }, 400)
const { id: subscription } = await call('subscription', sub)
const payload = {
  biz,
  hall,
  date,
  start: 600,
  duration: 60,
  phone: '+79990000002',
  prices: [100000, 100000],
  count: 2,
}
await call('book', { ...payload, count: 3 }, 400)
await call('book', { ...payload, start: 630 }, 400)
await call('book', { ...payload, promo: 'X' }, 403)
const stream = await fetch(root + 'live/' + biz, { signal: AbortSignal.timeout(12000) })
const reader = stream.body.getReader()
await reader.read()
const key = { 'idempotency-key': randomUUID() }
const { ids } = await call('book', payload, 200, key)
const target = instance
const msg = new TextDecoder().decode((await reader.read()).value)
assert.match(msg, /data: changed/)
await reader.cancel()
console.log('SSE reader', stream.headers.get('x-instance'), 'writer', target)
assert.deepEqual((await call('book', payload, 200, key)).ids, ids)
assert.equal((await cal()).bookings[0].starts.slice(11, 16), '05:00')
const d2 = new Date(Date.parse(date) + 14 * 86400000).toISOString().slice(0, 10)
assert.equal((await call('calendar', { biz, date: d2 })).bookings[0].id, ids[1])
const fromPartner = { biz, id: ids[1], action: 'arrived' }
await call('incoming', fromPartner, 401)
const headers = { authorization: 'Bearer ' + settings.secret, 'idempotency-key': randomUUID() }
await call('incoming', fromPartner, 200, headers)
await call('incoming', fromPartner, 200, headers)
for (let i = 0; i < 30; i++) {
  const rows = (await call('details', { biz })).events.filter(
    (e) => e.subscription === subscription,
  )
  if (rows.length === 2 && rows.every((e) => e.delivered && e.history.length === 2)) break
  if (i === 29) assert.fail(JSON.stringify(rows).slice(0, 650))
  await wait(600)
}
// Exhaust a delivery, then recover the original event through the admin retry.
const offline = { ...sub, target: 'mock-offline', attempts: 1, types: ['booking.updated'] }
const { id: offlineId } = await call('subscription', offline)
await call('change', { biz, id: ids[1], action: 'confirmed' })
async function delivery(recovered) {
  for (let i = 0; i < 40; i++) {
    const row = (await call('details', { biz, offset: recovered ? 30 : 0 })).events.find(
      (e) => e.subscription === offlineId,
    )
    if (recovered ? row?.delivered : row?.exhausted) return row
    await wait(500)
  }
  assert.fail('Delivery did not reach expected state')
}
const failed = await delivery(false)
assert.match(failed.error, /503/)
await call('subscription', { ...offline, id: offlineId, target: 'mock', enabled: false })
for (let i = 0; i < 32; i++)
  await call('change', { biz, id: ids[1], action: i % 2 ? 'confirmed' : 'arrived' })
assert.ok(!(await call('details', { biz })).events.some((e) => e.id === failed.id))
assert.ok((await call('details', { biz, failed: true })).events.some((e) => e.id === failed.id))
await call('subscription', { ...offline, id: offlineId, target: 'mock' })
await call('admin', { biz, action: 'retry', id: failed.id })
const retried = await delivery(true)
assert.equal(retried.id, failed.id)
assert.equal(retried.history.length, 2)
assert.equal(retried.exhausted, false)
const settingsInput = { biz, zone: 'Asia/Ashgabat', currency: 'TMT', policy }
await call('policy', { ...settingsInput, currency: 'USD' }, 409)
await call('policy', { ...settingsInput, zone: 'UTC' }, 409)
const flags = Object.fromEntries(Object.keys(policy.flags).map((k) => [k, false]))
await call('policy', { ...settingsInput, policy: { ...policy, flags, limits: {} } })
await call('report', report, 403)
await call('admin', { biz, action: 'site', name: 'Disabled' }, 403)
await call('subscription', sub, 403)
await call('incoming', fromPartner, 403, headers)
await call('change', { biz, id: ids[0], action: 'paid' }, 403)
await call('change', { biz, id: ids[0], action: 'remaining' }, 403)
await call('book', payload, 403)
await call('policy', settingsInput)
await call('login', { phone: '+79990000002', code: '0000' })
await call('change', { biz, id: ids[0], action: 'cancel' }, 409)
await call('details', { biz }, 403)
await call('incoming', { biz, id: ids[0], action: 'cancel' }, 200, {
  authorization: headers.authorization,
})
await call('incoming', { biz, id: ids[0], action: 'confirmed' }, 409, {
  authorization: headers.authorization,
})
console.log('Tenant, webhook, policy, cancellation and idempotency checks passed')
