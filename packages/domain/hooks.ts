import { z } from 'zod'
// Destinations are deployment-owned. Tenants never supply a URL or redirect.
export const destinations = new Map([
  ['mock', 'http://mock:3000/hook'],
  ['mock-retry', 'http://mock:3000/retry'],
  ['mock-offline', 'http://mock:3000/offline'],
])
export const subscriptionSchema = z.object({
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
