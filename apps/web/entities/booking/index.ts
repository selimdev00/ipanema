import type { Hall, Site } from '../hall'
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
export type Calendar = { business: Site; halls: Hall[]; sites: Site[]; bookings: Booking[] }
export type Selection = { hall: string; start: number; booking?: Booking; duration?: number }
