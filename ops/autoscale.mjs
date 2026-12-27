import { createHash } from 'node:crypto'
import { createServer } from 'node:net'
import { once } from 'node:events'
import { execFile, spawn } from 'node:child_process'
import { promisify } from 'node:util'
import { setTimeout as sleep } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import process from 'node:process'
import console from 'node:console'
import { performance } from 'node:perf_hooks'

const ceilings = { api: 6, worker: 8 }
const signals = {
  api: 'sum(rate(ipa_requests{job="api",route!~"/health|/metrics"}[30s]))',
  worker: 'max(ipa_queue_depth{job="worker"})',
}

export function config(env) {
  function number(key, fallback, max = 86400, min = 1) {
    const n = Number(env[key] ?? fallback)
    if (!Number.isInteger(n) || n < min || n > max)
      throw Error(`Invalid ${key}: expected ${min}..${max}`)
    return n
  }
  const services = Object.entries(ceilings).map(([name, ceiling]) => {
    const prefix = name.toUpperCase()
    const max = number(prefix + '_MAX', ceiling, ceiling)
    const min = number(prefix + '_MIN', 1, max)
    const mode = env[prefix + '_MODE'] ?? 'auto'
    if (!['auto', 'manual'].includes(mode)) throw Error('Invalid ' + prefix + '_MODE')
    return {
      name,
      min,
      max,
      mode,
      target: name === 'api' ? number('API_RPS', 30) : number('WORKER_READY', 10),
      up: number('UP_SECONDS', 10, 86400, 0),
      down: number('DOWN_SECONDS', 120),
      cooldown: number('COOLDOWN_SECONDS', 45),
    }
  })
  return { services, interval: number('POLL_SECONDS', 5), dry: number('DRY_RUN', 0, 1, 0) === 1 }
}

export function decide(policy, state, current, load, now) {
  const { name, min, max, target } = policy
  if (state.current !== current) {
    state.pending = null
    state.current = current
  }
  if (
    policy.mode !== 'auto' ||
    !Number.isInteger(current) ||
    current < 1 ||
    !Number.isFinite(load) ||
    load < 0 ||
    now < state.until
  ) {
    state.pending = null
    return current
  }
  const desired = Math.min(max, Math.max(min, Math.ceil(load / target)))
  // Require headroom on the remaining API instances and an empty ready queue.
  const safe = name === 'api' ? load <= (current - 1) * target * 0.7 : load === 0
  const direction = desired > current ? 'up' : desired < current && safe ? 'down' : null
  if (!direction) {
    state.pending = null
    return current
  }
  if (state.pending !== direction) {
    state.pending = direction
    state.since = now
  }
  if (now - state.since < policy[direction]) return current
  state.pending = null
  return direction === 'up' ? desired : current - 1
}

export async function metric(query, port = 9086) {
  const url = new globalThis.URL(`http://127.0.0.1:${port}/api/v1/query`)
  url.searchParams.set('query', query)
  const response = await globalThis.fetch(url, { signal: globalThis.AbortSignal.timeout(4000) })
  if (!response.ok) throw Error('Prometheus HTTP ' + response.status)
  const body = await response.json()
  const rows = body.data?.result
  const value = rows?.[0]?.value?.[1]
  if (
    body.status !== 'success' ||
    body.warnings?.length ||
    rows?.length !== 1 ||
    typeof value !== 'string' ||
    !value.trim() ||
    !Number.isFinite(Number(value)) ||
    Number(value) < 0
  )
    throw Error('Missing or invalid Prometheus sample')
  return Number(value)
}

const root = fileURLToPath(new globalThis.URL('../', import.meta.url))
const execute = promisify(execFile)
async function compose(...args) {
  const { stdout } = await execute('docker', ['compose', ...args], {
    cwd: root,
    timeout: 60000,
  })
  return stdout.trim()
}

const seconds = () => performance.now() / 1000
export async function tick(policy, state, dry, docker = compose, read = metric) {
  const { name, mode } = policy
  if (mode === 'manual') return
  try {
    const ids = await docker('ps', '--status', 'running', '-q', name)
    if (!ids) throw Error('No running replicas')
    const current = ids.split(/\s+/).length
    const up = `up{job="${name}"}`
    const [healthy, load] = await Promise.all([
      read(`count((${up} == 1) and (time() - timestamp(${up}) < 15))`),
      read(signals[name]),
    ])
    if (healthy !== current) throw Error('Incomplete scrape coverage')
    const next = decide(policy, state, current, load, seconds())
    console.log(JSON.stringify({ name, current, load, next, dry }))
    if (next !== current && !dry) {
      try {
        await docker(
          'up',
          '-d',
          '--no-deps',
          '--no-build',
          '--no-recreate',
          '--scale',
          name + '=' + next,
          name,
        )
      } finally {
        state.until = seconds() + policy.cooldown
      }
    }
  } catch (error) {
    state.pending = null
    console.error(name, 'hold:', error.message)
  }
}

// An exclusive loopback bind is released by the OS even after a crash.
// Never accept commands on the guard socket.
export async function acquire(project) {
  const port = 20000 + (createHash('sha256').update(project).digest().readUInt16BE() % 20000)
  const guard = createServer((socket) => socket.destroy())
  guard.listen({ host: '127.0.0.1', port, exclusive: true })
  try {
    await once(guard, 'listening')
  } catch (error) {
    if (error.code === 'EADDRINUSE')
      throw Error(`Controller already running for ${project} or guard port ${port} in use`)
    throw error
  }
  return guard
}

async function lifecycle(...args) {
  const child = spawn('docker', ['compose', ...args], { cwd: root, stdio: 'inherit' })
  const [code] = await once(child, 'close')
  if (code !== 0) throw Error(`Compose ${args[0]} failed`)
}

async function main() {
  const { services, interval, dry } = config(process.env)
  const start = process.argv[2] === '--start'
  if (process.argv.length > (start ? 3 : 2) || (start && dry))
    throw Error('Use node ops/autoscale.mjs for an existing stack, or sh ops/start.sh to start it')
  const { name, services: stack } = JSON.parse(await compose('config', '--format', 'json'))
  const port = stack.prometheus.ports.find(
    (p) => p.target === 9090 && p.host_ip === '127.0.0.1',
  )?.published
  if (!Number.isInteger(Number(port)) || Number(port) < 1)
    throw Error('Expected a loopback Prometheus port')
  const guard = await acquire(name)
  const stop = new globalThis.AbortController()
  for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(signal, () => stop.abort())
  let started = false
  try {
    if (start) {
      const scales = services.flatMap((s) => ['--scale', s.name + '=' + s.min])
      await lifecycle('up', '-d', '--build', ...scales)
      started = true
    }
    const states = services.map(() => ({}))
    console.log('Monitoring', name, 'via Prometheus on', port)
    while (!stop.signal.aborted) {
      for (const [i, service] of services.entries()) {
        if (stop.signal.aborted) break
        await tick(service, states[i], dry, compose, (query) => metric(query, port))
      }
      await sleep(interval * 1000, undefined, { signal: stop.signal }).catch((error) => {
        if (!stop.signal.aborted) throw error
      })
    }
  } finally {
    try {
      if (started || (start && stop.signal.aborted)) await lifecycle('stop')
    } finally {
      guard.close()
    }
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    await main()
  } catch (error) {
    console.error(error.message)
    process.exitCode = 1
  }
}
