import { describe, expect, it, vi } from 'vitest'
// @ts-expect-error Standalone host script has no TS declarations.
import { acquire, config, decide, tick } from '../../ops/autoscale.mjs'

const [api, worker] = config({}).services

describe('host autoscaler', () => {
  it('starts minimal and returns to a single replica after stable idle', () => {
    expect(config({}).services).toMatchObject([
      { name: 'api', min: 1, max: 6, target: 30, up: 10, down: 120, cooldown: 45 },
      { name: 'worker', min: 1, max: 8, target: 10, up: 10, down: 120, cooldown: 45 },
    ])
    for (const policy of [api, worker]) {
      const state = {}
      expect(decide(policy, state, 1, policy.target + 1, 0)).toBe(1)
      expect(decide(policy, state, 1, policy.target + 1, 10)).toBe(2)
      expect(decide(policy, state, 2, 0, 20)).toBe(2)
      expect(decide(policy, state, 2, 0, 139)).toBe(2)
      expect(decide(policy, state, 2, 0, 140)).toBe(1)
      expect(decide(policy, state, 1, 0, 300)).toBe(1)
    }
  })

  it('guards each Compose project until the controller exits', async () => {
    const name = 'autoscale-test-' + process.pid
    const guard = await acquire(name)
    try {
      await expect(acquire(name)).rejects.toThrow('already running')
    } finally {
      guard.close()
    }
    const replacement = await acquire(name)
    replacement.close()
  })

  it('rejects invalid limits before touching Compose', () => {
    for (const env of [
      { API_MAX: 7 },
      { WORKER_MAX: 9 },
      { API_MIN: 0 },
      { WORKER_MIN: 5, WORKER_MAX: 4 },
      { API_RPS: 'NaN' },
      { API_MODE: 'typo' },
    ])
      expect(() => config(env)).toThrow()
  })

  it('stabilizes independently and caps growth', () => {
    const a = {},
      w = {}
    expect(decide(api, a, 2, 900, 0)).toBe(2)
    expect(decide(worker, w, 2, 30, 5)).toBe(2)
    expect(decide(api, a, 2, 900, 10)).toBe(6)
    expect(decide(worker, w, 2, 90, 10)).toBe(2)
    expect(decide(worker, w, 2, 90, 15)).toBe(8)
  })

  it('requires continuous safe load and removes only one replica', () => {
    for (const [policy, unsafe] of [
      [api, 85],
      [worker, 1],
    ]) {
      const state = { until: 45 }
      for (const [time, load] of [
        [0, 0],
        [45, 0],
        [160, unsafe],
        [165, 0],
        [284, 0],
      ])
        expect(decide(policy, state, 5, load, time)).toBe(5)
      expect(decide(policy, state, 5, 0, 285)).toBe(4)
      expect(decide(policy, state, 2, 0, 600)).toBe(2)
    }
  })

  it('holds on partial data, respects manual mode and dry runs, then cools down', async () => {
    const policy = { ...api, up: 0 }
    const docker = vi.fn(async (..._args: string[]) => 'a\nb')
    const read = vi.fn(async (q: string): Promise<number> => (q.startsWith('count') ? 2 : 91))
    const state = { pending: 'up' }
    await tick({ ...policy, mode: 'manual' }, state, false, docker, read)
    expect(docker).not.toHaveBeenCalled()
    read.mockResolvedValueOnce(1)
    await tick(policy, state, false, docker, read)
    expect(state.pending).toBeNull()
    await tick(policy, state, true, docker, read)
    expect(docker).toHaveBeenCalledTimes(2)
    await tick(policy, state, false, docker, read)
    expect(docker).toHaveBeenLastCalledWith(
      'up',
      '-d',
      '--no-deps',
      '--no-build',
      '--no-recreate',
      '--scale',
      'api=4',
      'api',
    )
    await tick(policy, state, false, docker, read)
    expect(docker).toHaveBeenCalledTimes(5)
    expect(read).toHaveBeenCalledWith(
      'sum(rate(ipa_requests{job="api",route!~"/health|/metrics"}[30s]))',
    )
  })
})
