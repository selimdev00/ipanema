import { randomUUID } from 'node:crypto'
import { setTimeout as wait } from 'node:timers/promises'
import { env } from 'node:process'
import assert from 'node:assert/strict'
const { fetch, AbortSignal, console } = globalThis
assert.match(env.COMPOSE_PROJECT_NAME ?? '', /^ipa-cycle-[0-9a-f]{12}$/)
const biz = '11111111-1111-4111-8111-111111111111'
const date = new Date(Date.now() + 90 * 86400000).toISOString().slice(0, 10)
const counts = new Map()
async function post(op, body, cookie = '') {
  const r = await fetch('http://127.0.0.1:' + env.IPANEMA_PORT + '/api/v1/' + op, {
    method: 'POST',
    headers: { cookie, 'content-type': 'application/json', 'idempotency-key': randomUUID() },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(8000),
  })
  assert.equal(r.status, 200, op + ' HTTP ' + r.status)
  const value = await r.json()
  if (op === 'login') return r.headers.get('set-cookie').split(';')[0]
  if (op === 'calendar') {
    assert.equal(value.halls.length, 30)
    const id = r.headers.get('x-instance')
    assert.ok(id)
    counts.set(id, (counts.get(id) ?? 0) + 1)
  }
  return value
}
const clients = []
for (let i = 1; i <= 8; i++)
  clients.push(await post('login', { phone: '+7999000000' + i, code: '0000' }))
const owner = clients[0]
const { halls } = await post('calendar', { biz, date }, owner)
async function writes() {
  for (const hall of halls.slice(0, 16)) {
    const slot = {
      biz,
      hall: hall.id,
      date,
      start: 600,
      duration: 60,
      count: 52,
      prices: Array(52).fill(100000),
    }
    const { ids } = await post('book', slot, owner)
    assert.equal(ids.length, 52)
  }
}
// Keep each account within its normal per-minute quota.
async function reads(cookie, i) {
  await wait(i * 23)
  const end = Date.now() + 70000
  while (Date.now() < end) {
    const t = Date.now()
    await post('calendar', { biz, date, public: true }, cookie)
    await wait(Math.max(0, 180 - (Date.now() - t)))
  }
}
await Promise.all([writes(), ...clients.map(reads)])
console.log('Calendar responses by instance', Object.fromEntries(counts))
assert.equal(counts.size, 2)
// Confirm both consumers actually received jobs. The queue depth alone is shared.
const query = encodeURIComponent('ipa_consumed{job="worker"}')
const response = await fetch(
  'http://127.0.0.1:' + env.PROMETHEUS_PORT + '/api/v1/query?query=' + query,
  { signal: AbortSignal.timeout(4000) },
)
assert.equal(response.status, 200)
const workers = (await response.json()).data.result
console.log(
  'Deliveries received by worker',
  workers.map((row) => [row.metric.instance, Number(row.value[1])]),
)
assert.equal(workers.length, 2)
assert.ok(workers.every((row) => Number(row.value[1]) > 0))
