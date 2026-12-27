import assert from 'node:assert/strict'
import { setTimeout as wait } from 'node:timers/promises'
import process from 'node:process'
const { fetch, console, AbortSignal } = globalThis
const [api = 1, worker = 1] = process.argv.slice(2).map(Number)
assert.ok(
  Number.isInteger(api) &&
    api > 0 &&
    api <= 6 &&
    Number.isInteger(worker) &&
    worker > 0 &&
    worker <= 8,
  'node tests/discovery.mjs [API_COUNT WORKER_COUNT]',
)

async function get(port, path) {
  const response = await fetch(`http://127.0.0.1:${Number(port)}${path}`, {
    signal: AbortSignal.timeout(4000),
  })
  assert.ok(response.ok, path + ' HTTP ' + response.status)
  return response.json()
}

const deadline = Date.now() + 60000
while (true) {
  try {
    const { data } = await get(process.env.PROMETHEUS_PORT ?? 9086, '/api/v1/targets')
    const n = (job) =>
      data.activeTargets.filter((t) => t.labels.job === job && t.health === 'up').length
    assert.deepEqual(
      [n('api'), n('worker'), data.activeTargets.length],
      [api, worker, api + worker],
      'Prometheus targets did not converge',
    )

    const ids = {}
    for (let i = 0; i < api * 12; i++) {
      const { instance } = await get(process.env.IPANEMA_PORT ?? 8086, '/health')
      assert.ok(instance, 'Missing API identity')
      ids[instance] = (ids[instance] ?? 0) + 1
    }
    assert.equal(Object.keys(ids).length, api)
    console.log({ api, worker, requests: ids })
    break
  } catch (error) {
    if (Date.now() >= deadline) throw error
    await wait(1000)
  }
}
