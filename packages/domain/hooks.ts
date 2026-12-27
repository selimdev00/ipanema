import { z } from 'zod'
import type { Tx } from '../database/db.ts'
import { requireThat as check } from './pricing.ts'
// Destinations are deployment-owned. Tenants never supply a URL or redirect.
export const destinations = new Map([
  ['mock', 'http://mock:3000/hook'],
  ['mock-retry', 'http://mock:3000/retry'],
  ['mock-offline', 'http://mock:3000/offline'],
])
const schema = z.object({
  id: z.uuid().optional(),
  name: z.string().trim().min(1).max(64),
  enabled: z.boolean(),
  target: z.string().refine((value) => destinations.has(value)),
  types: z
    .array(z.enum(['booking.created', 'booking.updated', 'booking.cancelled']))
    .min(1)
    .max(3),
  timeout: z.number().int().min(100).max(5000),
  attempts: z.number().int().min(1).max(8),
  backoff: z.number().int().min(1).max(60),
})
export async function subscription(t: Tx, biz: string, input: unknown) {
  const a = schema.parse(input)
  const rows = a.id
    ? await t`update subscriptions set name=${a.name},enabled=${a.enabled},target=${a.target},types=${a.types},timeout=${a.timeout},attempts=${a.attempts},backoff=${a.backoff} where id=${a.id} and biz=${biz} returning id`
    : await t`insert into subscriptions(biz,name,enabled,target,types,timeout,attempts,backoff) values(${biz},${a.name},${a.enabled},${a.target},${a.types},${a.timeout},${a.attempts},${a.backoff}) returning id`
  check(rows.length, 'Подписка не найдена', 404)
  return rows[0]
}
