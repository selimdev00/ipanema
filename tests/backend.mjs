import { randomUUID } from 'node:crypto'
import { env } from 'node:process'
import assert from 'node:assert/strict'
const { fetch, console } = globalThis
const root = 'http://127.0.0.1:' + Number(env.IPANEMA_PORT ?? 8086) + '/api/v1/'
let cookie = ''
async function post(op, data = {}, status = 200, key = randomUUID()) {
  const response = await fetch(root + op, {
    method: 'POST',
    headers: { cookie, 'content-type': 'application/json', 'idempotency-key': key },
    body: JSON.stringify(data),
  })
  const body = await response.json()
  assert.equal(response.status, status, op + ' ' + (body.error ?? ''))
  if (op === 'login') cookie = response.headers.get('set-cookie').split(';')[0]
  return body
}
await post('mine', {}, 401)
await post('login', { phone: '+79990000001', code: '0000' })
const biz = '11111111-1111-4111-8111-111111111111'
const today = new Date(Date.now() + 10800000).toISOString().slice(0, 10)
const date = new Date(Date.now() + 90 * 86400000).toISOString().slice(0, 10)
const { halls } = await post('calendar', { biz, date })
const [one, two] = halls
const report = async () =>
  Object.fromEntries(
    (await post('report', { biz, from: today, to: today })).map((h) => [h.id, Number(h.revenue)]),
  )
const before = await report()
const slot = { biz, hall: one.id, date, start: 600, duration: 60, prices: [100000] }
await post('preview', { ...slot, date: '0000-01-01' }, 400)
await post('preview', { ...slot, date: '9999-12-31', count: 2 }, 400)
await post('admin', { biz, action: 'retry', id: randomUUID() }, 404)
await post('book', { ...slot, biz: '22222222-2222-4222-8222-222222222222' }, 404)
const key = randomUUID()
const results = await Promise.all(Array.from({ length: 8 }, () => post('book', slot, 200, key)))
const [id] = results[0].ids
for (const result of results) assert.deepEqual(result.ids, [id])
await post('book', { ...slot, duration: 90 }, 409, key)
const change = (action, status) => post('change', { biz, id, action }, status)
const paid = await Promise.allSettled([change('paid'), change('paid')])
assert.equal(paid.filter((r) => r.status === 'fulfilled').length, 1)
assert.equal(paid.find((r) => r.status === 'rejected').reason.actual, 409)
await post('book', { ...slot, id, hall: two.id })
const after = await report()
assert.equal(after[one.id], before[one.id] + 100000)
assert.equal(after[two.id], before[two.id])
const view = await post('calendar', { biz, date, public: true })
assert.deepEqual(Object.keys(view.bookings.find((b) => b.hall === two.id)).sort(), [
  'ends',
  'hall',
  'starts',
])
await change('cancel')
await change('refunded')
await change('refunded', 409)
assert.deepEqual(await report(), before)
await post('logout')
await post('details', { biz }, 401)
console.log(
  'Concurrent replay, payment locking, transfer ledger, public projection and invalid DTO checks passed',
)
