import type { config, discount } from '../contracts/index.ts'
import type { z } from 'zod'
export function requireThat(ok: unknown, message: string, status = 400): asserts ok {
  if (!ok) throw Object.assign(Error(message), { statusCode: status })
}
type Config = z.infer<typeof config>
export function validate(c: Config) {
  requireThat(c.close > c.open, 'Проверьте часы работы')
  for (const a of c.rules) {
    requireThat(a.to > a.from, 'Проверьте интервал тарифа')
    requireThat(
      !c.rules.some(
        (b) =>
          a !== b &&
          a.min === b.min &&
          a.from < b.to &&
          a.to > b.from &&
          a.days.some((d) => b.days.includes(d)),
      ),
      'Тарифы пересекаются',
    )
  }
}
export function price(
  c: Config,
  date: string,
  start: number,
  duration: number,
  d?: z.infer<typeof discount>,
) {
  const day = new Date(date).getUTCDay()
  requireThat(
    c.days.includes(day) && start >= c.open && start + duration <= c.close,
    'Зал закрыт · ' + date,
  )
  let raw = 0
  const items = []
  for (let t = start; t < start + duration; t += 30) {
    const rate =
      c.rules
        .filter((r) => r.days.includes(day) && r.from <= t && r.to > t && duration >= r.min)
        .sort((a, b) => b.min - a.min)[0]?.rate ?? c.base
    items.push({ start: t, rate })
    raw += rate * 50
  }
  return {
    items,
    raw,
    discount: d ?? null,
    total: Math.max(
      0,
      raw - (d ? (d.kind === 'percent' ? Math.round((raw * d.value) / 100) : d.value * 100) : 0),
    ),
  }
}
