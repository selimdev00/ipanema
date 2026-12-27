import { z } from 'zod'
export const phone = z.string().regex(/^\+\d{10,15}$/)
export const calendarDate = z.iso.date().refine((value) => !value.startsWith('0000'))
const days = z.array(z.number().int().min(0).max(6)).min(1)
const minute = z.number().int().min(0).max(1440).multipleOf(30)
const money = z.number().int().min(1).max(100000)
export const config = z.object({
  days,
  open: minute,
  close: minute,
  base: money,
  rules: z.array(z.object({ days, from: minute, to: minute, min: minute, rate: money })).max(32),
})
export const discount = z
  .object({ kind: z.enum(['percent', 'fixed']), value: money })
  .refine((d) => d.kind === 'fixed' || d.value <= 100)
export const slot = z.object({
  hall: z.uuid().toLowerCase(),
  date: calendarDate,
  start: minute,
  duration: minute.min(30),
  count: z.number().int().min(1).max(52).default(1),
  promo: z.string().max(40).optional(),
  discount: discount.optional(),
  phone: phone.optional(),
  id: z.uuid().toLowerCase().optional(),
  prices: z.array(z.number().int().nonnegative()).max(52).optional(),
})
const name = z.string().trim().min(1).max(80)
export const admin = z.discriminatedUnion('action', [
  z.object({
    action: z.enum(['archiveHall', 'archiveSubscription']),
    id: z.uuid(),
    archived: z.boolean(),
  }),
  z.object({ action: z.literal('site'), name }),
  z.object({ action: z.literal('editSite'), id: z.uuid(), name }),
  z.object({ action: z.enum(['deleteSite', 'deletePromo']), id: z.uuid() }),
  z.object({
    action: z.literal('editPromo'),
    id: z.uuid(),
    code: z.string().trim().min(1).max(40),
    discount,
    until: calendarDate,
  }),
  z.object({
    action: z.literal('hall'),
    id: z.uuid().toLowerCase().optional(),
    name,
    site: z.uuid().toLowerCase(),
    config,
  }),
  z.object({
    action: z.enum(['promo', 'createPromo']),
    code: z.string().trim().min(1).max(40),
    discount,
    until: calendarDate,
  }),
  z.object({ action: z.literal('hooks'), enabled: z.boolean() }),
  z.object({ action: z.literal('retry'), id: z.uuid().toLowerCase() }),
])
export const change = z.object({
  id: z.uuid().toLowerCase(),
  action: z.enum(['cancel', 'remaining', 'paid', 'refunded', 'arrived', 'confirmed']),
})
