import type { config } from '../../../../packages/contracts'
import type { z } from 'zod'
export type Config = z.infer<typeof config>
export type Site = { id: string; name: string }
export type Hall = Site & { config: Config; site: string }
export const days = ['Вс', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб']
export const clock = (n: number) =>
  String(Math.floor(n / 60)).padStart(2, '0') + ':' + String(n % 60).padStart(2, '0')
const formats = new Map<string, Intl.DateTimeFormat>()
export function localTime(zone: string, instant: Date = new Date()) {
  let format = formats.get(zone)
  if (!format) {
    format = new Intl.DateTimeFormat('sv-SE', {
      timeZone: zone,
      dateStyle: 'short',
      timeStyle: 'short',
    })
    formats.set(zone, format)
  }
  return format.format(instant)
}
export const today = (zone: string) => localTime(zone).slice(0, 10)
export const plus = (date: string, n: number) =>
  new Date(Date.parse(date) + 86400000 * n).toISOString().slice(0, 10)
export const minutes = (s: string, zone: string) => {
  const t = localTime(zone, new Date(s))
  return +t.slice(11, 13) * 60 + +t.slice(14, 16)
}
export const times = (from = 0, to = 1440, step = 30): [string, string][] =>
  Array.from({ length: (to - from) / step + 1 }, (_, i) => [
    String(from + i * step),
    clock(from + i * step),
  ])
export const unit = (currency: string) => (currency === 'RUB' ? '₽' : currency)
export const money = (n: number, currency: string) =>
  (n / 100).toLocaleString('ru-RU') + ' ' + unit(currency)
