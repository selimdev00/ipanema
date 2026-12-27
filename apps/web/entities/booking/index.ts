import type { Policy as TenantPolicy } from '../../../../packages/domain/policy'
import type { Hall, Site } from '../hall/@x/booking'
export type Booking = {
  id: string
  biz: string
  hall: string
  phone: string
  starts: string
  ends: string
  series?: string
  status: string
  payment: string
  quote: { total: number; discount?: { kind: string; value: number } }
}
export type Selection = { hall: string; start: number; booking?: Booking; duration?: number }

export type Policy = Omit<TenantPolicy, 'limits'>
export type Business = Site & { zone: string; currency: string; policy: Policy }
export type Calendar = {
  archivedHalls: Pick<Hall, 'id' | 'name' | 'site'>[]
  business: Business
  halls: Hall[]
  sites: Site[]
  bookings: Booking[]
}
export { useCalendar } from './calendar'
