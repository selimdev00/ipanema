import type { config } from '../../../../packages/contracts'
import type { z } from 'zod'
export type Config = z.infer<typeof config>
export type Site = { id: string; name: string }
export type Hall = Site & { config: Config; site: string }
export const days = ['Вс', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб']
export const clock = (n: number) =>
  String(Math.floor(n / 60)).padStart(2, '0') + ':' + String(n % 60).padStart(2, '0')
export const now = () => new Date(Date.now() + 10800000).toISOString()
export const plus = (date: string, n: number) =>
  new Date(Date.parse(date) + 86400000 * n).toISOString().slice(0, 10)
export const minutes = (s: string) => {
  const d = new Date(Date.parse(s) + 10800000)
  return d.getUTCHours() * 60 + d.getUTCMinutes()
}
export const times = (from = 0, to = 1440): [string, string][] =>
  Array.from({ length: (to - from) / 30 + 1 }, (_, i) => [
    String(from + i * 30),
    clock(from + i * 30),
  ])
export const money = (n: number) => Number(n / 100).toLocaleString('ru-RU') + ' ₽'
