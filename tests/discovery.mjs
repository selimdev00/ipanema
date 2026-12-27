import assert from 'node:assert/strict'
import { setTimeout as wait } from 'node:timers/promises'
import process from 'node:process'
const { fetch, console } = globalThis
const [api, worker] = process.argv.slice(2).map(Number)
assert.ok(api && worker, 'node tests/discovery.mjs API_COUNT WORKER_COUNT')
for (let i = 0; i < 45; i++) {
  const response = await fetch('http://127.0.0.1:9086/api/v1/targets')
  const { data } = await response.json()
  const n = (job) =>
    data.activeTargets.filter((t) => t.labels.job === job && t.health === 'up').length
  if (n('api') === api && n('worker') === worker && data.activeTargets.length === api + worker)
    break
  if (i === 44) assert.fail('Prometheus targets did not converge')
  await wait(1000)
}
const ids = {}
for (let i = 0; i < api * 12; i++) {
  const { instance } = await (await fetch('http://127.0.0.1:8086/health')).json()
  ids[instance] = (ids[instance] ?? 0) + 1
}
assert.equal(Object.keys(ids).length, api)
console.log({ api, worker, requests: ids })
