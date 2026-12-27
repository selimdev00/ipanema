import { env as testEnv } from 'node:process'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { env } from 'node:process'
import { setTimeout as wait } from 'node:timers/promises'

const biz = '11111111-1111-4111-8111-111111111111'
const expected = Number(env.EXPECTED_API ?? 2)
let cookie = ''
async function post(op, payload) {
  const response = await globalThis.fetch(
    `http://127.0.0.1:${Number(testEnv.IPANEMA_PORT ?? 8086)}/api/v1/` + op,
    {
      method: 'POST',
      headers: { cookie, 'content-type': 'application/json', 'idempotency-key': randomUUID() },
      body: JSON.stringify(payload),
      signal: globalThis.AbortSignal.timeout(15000),
    },
  )
  if (op === 'login') cookie = response.headers.get('set-cookie')?.split(';')[0]
  return {
    status: response.status,
    instance: response.headers.get('x-instance'),
    data: await response.json(),
  }
}
async function request(op, payload) {
  const { status, data } = await post(op, payload)
  assert.equal(status, 200, op + ' ' + status + ' ' + (data.error ?? ''))
  return data
}

await request('login', { phone: '+79990000001', code: '0000' })
assert.ok(cookie)
const { settings } = await request('details', { biz })
assert.ok(settings.enabled && settings.policy.flags.hooks, 'Enable demo webhooks first')
const date = new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10)
const { halls, bookings } = await request('calendar', { biz, date })
const free = halls.filter((h) => !bookings.some((b) => b.hall === h.id)).slice(0, 10)
assert.equal(free.length, 10, 'Need ten empty demo halls on ' + date)
async function slot(hall) {
  const payload = { biz, hall: hall.id, date, start: 600, duration: 60 }
  const [preview] = await request('preview', payload)
  assert.equal(preview.busy, false)
  return { ...payload, prices: [preview.quote.total] }
}

const target = await slot(free[0])
const ids = []
try {
  const results = await Promise.allSettled(Array.from({ length: 100 }, () => post('book', target)))
  const responses = results.filter((r) => r.status === 'fulfilled').map((r) => r.value)
  const wins = responses.filter((r) => r.status === 200)
  for (const win of wins) ids.push(...win.data.ids)
  const failure = results.find((r) => r.status === 'rejected')
  if (failure) throw failure.reason
  const conflicts = responses.filter((r) => r.status === 409).length
  const routes = {}
  for (const { instance } of responses) {
    assert.ok(instance, 'Missing X-Instance')
    routes[instance] = (routes[instance] ?? 0) + 1
  }
  globalThis.console.log({ routes, winners: wins.length, conflicts })
  assert.equal(wins.length, 1)
  assert.equal(ids.length, 1)
  assert.equal(conflicts, 99)
  assert.equal(Object.keys(routes).length, expected, 'Unexpected number of API replicas')
  const after = await request('calendar', { biz, date })
  assert.deepEqual(
    after.bookings.filter((b) => b.hall === target.hall).map((b) => b.id),
    ids,
  )
  for (const hall of free.slice(1)) {
    ids.push(...(await request('book', await slot(hall))).ids)
  }
} finally {
  await Promise.all(ids.map((id) => request('change', { biz, id, action: 'cancel' })))
}

// details exposes only the latest 30 events. Keep this batch below that limit.
const pending = new Set(
  ids.flatMap((id) => ['booking.created', 'booking.cancelled'].map((type) => id + '/' + type)),
)
const deadline = Date.now() + 45000
while (pending.size && Date.now() < deadline) {
  const { events } = await request('details', { biz })
  for (const { body, delivered } of events) if (delivered) pending.delete(body.id + '/' + body.type)
  if (pending.size) await wait(500)
}
assert.equal(pending.size, 0, 'Undelivered events: ' + [...pending].join(', '))
globalThis.console.log({ delivered: ids.length * 2 })
