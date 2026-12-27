import { it, expect, vi } from 'vitest'
import { subscribeCalendar } from '../../apps/api/stream'
it('retries failed SSE subscription setup without terminating the API', async () => {
  vi.useFakeTimers()
  const subscribe = vi.fn().mockRejectedValueOnce(Error('Command timed out')).mockResolvedValue(1)
  const stop = subscribeCalendar({ subscribe })
  try {
    await vi.advanceTimersByTimeAsync(5000)
    expect(subscribe).toHaveBeenCalledTimes(2)
    expect(subscribe).toHaveBeenLastCalledWith('calendar')
  } finally {
    stop()
    vi.useRealTimers()
  }
})
