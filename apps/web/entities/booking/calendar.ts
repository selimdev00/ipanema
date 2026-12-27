import { useState } from 'react'
import { useApi } from '../../shared/api'
import { today } from '../hall/@x/booking'
import type { Calendar } from './index'

export function useCalendar(biz: string, customer = false) {
  const [previous, remember] = useState<Calendar>()
  const [selected, setDate] = useState('')
  const [context, setContext] = useState({ biz, zone: 'Europe/Moscow' })
  const date = selected || today(context.zone)
  const { data, error } = useApi<Calendar>(
    'calendar',
    { biz, date, ...(customer ? { public: true } : {}) },
    !!biz,
  )
  const zone = data?.business.zone
  if (context.biz !== biz || (zone && context.zone !== zone)) {
    setContext({ biz, zone: zone ?? 'Europe/Moscow' })
    setDate('')
    remember(undefined)
  }
  function pick(next: string) {
    // Retain the toolbar while fetching a new day, never expose old availability.
    if (data) remember(data)
    setDate(next)
  }
  const pending = !data && !error
  return {
    date,
    pick,
    pending,
    data: data ?? (pending && previous?.business.id === biz ? previous : undefined),
    error,
  }
}
