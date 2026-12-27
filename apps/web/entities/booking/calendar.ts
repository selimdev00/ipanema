import { useState } from 'react'
import { useApi } from '../../shared/api'
import { today } from '../hall/@x/booking'
import type { Calendar } from './index'

export function useCalendar(biz: string, customer = false) {
  const [selected, pick] = useState('')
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
    pick('')
  }
  return { date, pick, data, error }
}
