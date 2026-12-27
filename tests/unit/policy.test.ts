import { it, expect } from 'vitest'
import { validSlot, type Policy } from '../../packages/domain/policy'
const p: Policy = {
  interval: 60,
  maxCount: 4,
  repeatWeeks: 2,
  cancelHours: 24,
  flags: {
    discounts: false,
    series: true,
    locations: true,
    hooks: true,
    payments: true,
    analytics: true,
  },
  limits: {},
}
const slot = { start: 600, duration: 60, count: 4 }
it('guards the configured interval and series length', () => {
  expect(() => validSlot(p, slot)).not.toThrow()
  for (const change of [{ start: 630 }, { duration: 30 }, { count: 5 }, { promo: 'DANCE10' }])
    expect(() => validSlot(p, { ...slot, ...change })).toThrow()
})
