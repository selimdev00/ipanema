import { z } from 'zod'
import { requireThat as check } from './pricing.ts'
const int = (min: number, max: number) => z.number().int().min(min).max(max)
const flags = z.object({
  series: z.boolean(),
  discounts: z.boolean(),
  analytics: z.boolean(),
  payments: z.boolean(),
  locations: z.boolean(),
  hooks: z.boolean(),
})
export const settings = z.object({
  zone: z.enum(['Europe/Moscow', 'Asia/Ashgabat', 'UTC', 'Asia/Dubai', 'Asia/Tashkent']),
  currency: z.enum(['RUB', 'USD', 'EUR', 'TMT']),
  policy: z.object({
    interval: z.union([z.literal(30), z.literal(60)]),
    repeatWeeks: int(1, 4),
    maxCount: int(1, 52),
    cancelHours: int(0, 168),
    flags,
    limits: z.record(z.string().regex(/^[a-z]{2,25}$/), int(1, 10000)),
  }),
})
export type Policy = z.infer<typeof settings>['policy']
export function enabled(p: Policy, key: keyof Policy['flags']) {
  check(p.flags[key], 'Функция отключена', 403)
}
export function validSlot(
  p: Policy,
  s: { start: number; duration: number; count: number; promo?: string; discount?: unknown },
) {
  if (s.count > 1) enabled(p, 'series')
  if (s.discount || s.promo) enabled(p, 'discounts')
  check(s.count <= p.maxCount, 'Превышен лимит повторов')
  check(
    s.start % p.interval === 0 && s.duration % p.interval === 0,
    'Шаг бронирования · ' + p.interval + ' мин',
  )
}
