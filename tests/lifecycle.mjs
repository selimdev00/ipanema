import { env as testEnv } from 'node:process'
import { randomUUID } from 'node:crypto'
import assert from 'node:assert/strict'
const { fetch, console } = globalThis
const biz = '11111111-1111-4111-8111-111111111111'
let cookie = ''
async function post(op, p = {}, status = 200) {
  const res = await fetch(`http://127.0.0.1:${Number(testEnv.IPANEMA_PORT ?? 8086)}/api/v1/` + op, {
    method: 'POST',
    headers: { cookie, 'content-type': 'application/json', 'idempotency-key': randomUUID() },
    body: JSON.stringify({ biz, ...p }),
  })
  const body = await res.json()
  if (op === 'login') cookie = res.headers.get('set-cookie').split(';')[0]
  assert.equal(res.status, status, op + ' ' + JSON.stringify(body).slice(0, 120))
  return body
}
await post('login', { phone: '+79990000001', code: '0000' })
const date = new Date(Date.now() + 50 * 86400000).toISOString().slice(0, 10)
const today = new Date(Date.now() + 10800000).toISOString().slice(0, 10)
const calendar = () => post('calendar', { date })
const hall = (await calendar()).halls.at(-1).id
const quote = { hall, start: 1050, date, duration: 90, count: 4, promo: 'DANCE10' }
const prices = (await post('preview', quote)).map((r) => r.quote.total)
assert.deepEqual(prices, Array(4).fill(180000))
const change = (id, action) => post('change', { id, action })
const revenue = async () =>
  Number((await post('report', { from: today, to: today })).find((h) => h.id === hall).revenue)
const initial = await revenue()
const block = {
  ...quote,
  date: new Date(Date.parse(date) + 7 * 86400000).toISOString().slice(0, 10),
  count: 1,
  prices,
}
const [id] = (await post('book', block)).ids
await post('book', { ...quote, prices }, 409)
assert.ok(!(await calendar()).bookings.some((b) => b.hall === hall))
await change(id, 'cancel')
const { ids } = await post('book', { ...quote, prices })
await post('book', { ...block, id: ids[0] }, 409)
assert.ok((await calendar()).bookings.some((b) => b.id === ids[0]))
await post('book', { ...quote, id: ids[0], count: 1, start: 600, prices: [135000] })
await post('book', { ...quote, id: ids[0], count: 1, prices })
for (const id of ids) await change(id, 'paid')
assert.equal(await revenue(), initial + 720000)
await change(ids[0], 'cancel')
await change(ids[0], 'refunded')
assert.equal(await revenue(), initial + 540000)
await change(ids[1], 'remaining')
for (const id of ids.slice(1)) await change(id, 'refunded')
assert.equal(await revenue(), initial)
console.log(
  'Series atomicity, failed and successful moves, pricing, payments, refunds and reports passed',
)
