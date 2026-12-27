import { it, expect } from 'vitest'
import { price, validate } from '../../packages/domain/pricing'
const date = '2027-01-04',
  rule = { days: [1], from: 1080, to: 1320, min: 0, rate: 1500 }
const c = { days: [1], open: 480, close: 1320, base: 1000, rules: [rule] }
it('splits rates before discount', () => {
  expect(price(c, date, 1050, 90).total).toBe(200000)
  expect(price(c, date, 1050, 90, { kind: 'percent', value: 10 }).total).toBe(180000)
})
it('applies the longest matching tier', () =>
  expect(
    price({ ...c, rules: [rule, { ...rule, min: 90, rate: 800 }] }, date, 1080, 90).total,
  ).toBe(120000))
it('rejects ambiguous rates', () =>
  expect(() => validate({ ...c, rules: [rule, { ...rule }] })).toThrow())
it('respects opening days', () => expect(() => price(c, '2027-01-05', 500, 60)).toThrow())
it('caps discounts', () =>
  expect(price(c, date, 480, 30, { kind: 'fixed', value: 999 }).total).toBe(0))
