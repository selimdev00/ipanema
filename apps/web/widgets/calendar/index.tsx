import { Auth } from '../../features/auth'
import { useState } from 'react'
import { ChevronLeft, ChevronRight, Plus } from 'lucide-react'
import { Button, Field, Choice } from '../../shared/ui'
import { localTime, minutes, money, plus, times } from '../../entities/hall'
import type { Calendar, Selection } from '../../entities/booking'
import { BookingEditor } from '../../features/booking'
import { price } from '../../../../packages/domain/pricing'
export function Schedule({
  biz,
  data,
  date,
  pick,
  staff = false,
}: {
  biz: string
  data: Calendar
  date: string
  pick: (v: string) => void
  staff?: boolean
}) {
  const [site, set] = useState('all'),
    [selection, select] = useState<Selection>(),
    [duration, len] = useState(60)
  const {
    zone,
    currency,
    policy: { interval, flags },
  } = data.business
  const halls = data.halls.filter((h) => site === 'all' || h.site === site)
  const reservations = data.bookings.map((booking) => {
    const from = minutes(booking.starts, zone)
    return {
      booking,
      from,
      to: from + (Date.parse(booking.ends) - Date.parse(booking.starts)) / 60000,
    }
  })
  // Keep existing half-hour bookings visible after switching to hourly slots.
  const step =
    staff && reservations.some((r) => r.from % interval || r.to % interval) ? 30 : interval
  const start = Math.floor(Math.min(480, ...halls.map((h) => h.config.open)) / interval) * interval,
    end = Math.max(1320, ...halls.map((h) => h.config.close))
  const now = localTime(zone),
    today = now.slice(0, 10)
  const slotsForDay = times(start, end - 1, step)
  return (
    <>
      <div className="toolbar">
        <div className="flex items-center gap-1">
          <Button aria-label="Назад" onClick={() => pick(plus(date, -1))}>
            <ChevronLeft size={17} />
          </Button>
          <Field
            label=""
            type="date"
            aria-label="Дата"
            value={date}
            onChange={(e) => e.target.value && pick(e.target.value)}
          />
          <Button aria-label="Вперёд" onClick={() => pick(plus(date, 1))}>
            <ChevronRight size={17} />
          </Button>
          <Button className="soft" onClick={() => pick(today)}>
            Сегодня
          </Button>
        </div>
        {flags.locations && (
          <Choice
            label="Филиал"
            value={site}
            onChange={set}
            options={[
              ['all', 'Все филиалы'],
              ...data.sites.map((s) => [s.id, s.name] as [string, string]),
            ]}
          />
        )}
        {!staff && (
          <Choice
            label="Длительность"
            value={String(duration)}
            options={times(interval, 720, interval).map(([v]) => [v, v + ' мин'])}
            onChange={(s) => len(+s)}
          />
        )}
        {staff && halls.length > 0 && (
          <Button
            className="primary md:ml-auto"
            onClick={() =>
              select({
                hall: halls[0].id,
                start: Math.ceil(halls[0].config.open / interval) * interval,
              })
            }
          >
            <Plus size={16} />
            Бронь
          </Button>
        )}
      </div>
      {staff && (
        <div className="flex flex-wrap gap-4 mb-4 text-xs text-stone-600">
          <span>Время · {zone}</span>
          <span>○ Свободно</span>
          {flags.payments ? (
            <>
              <span className="text-teal-800">● Оплачено</span>
              <span className="text-orange-800">● Без оплаты</span>
            </>
          ) : (
            <span>Занято</span>
          )}
          <span>▧ Закрыто</span>
        </div>
      )}
      {!halls.length && <p>Залов пока нет. Добавьте первый зал в разделе «Залы и тарифы».</p>}
      <div className={staff ? 'timeline' : 'grid gap-4 md:grid-cols-2'}>
        {staff && (
          <div className="track head">
            <b>Залы · {halls.length}</b>
            {slotsForDay.map(([m, t], i) => (
              <span key={m}>{step === 60 || i % 2 === 0 ? t : ''}</span>
            ))}
          </div>
        )}
        {halls.map((h) => {
          const c = h.config,
            bookings = reservations.filter((r) => r.booking.hall === h.id),
            open = c.days.includes(new Date(date).getUTCDay())
          const room = (
            <b>
              {h.name}
              {flags.locations && <small>{data.sites.find((s) => s.id === h.site)?.name}</small>}
            </b>
          )
          const slots = slotsForDay.map(([m, t]) => {
            const n = +m,
              closed = n % interval !== 0 || !open || n < c.open || n + interval > c.close,
              past = date < today || (date === today && t <= now.slice(11, 16))
            const b = bookings.find((r) => r.from <= n && r.to > n)?.booking
            if (!staff) {
              if (
                closed ||
                past ||
                n + duration > c.close ||
                bookings.some((r) => r.from < n + duration && r.to > n)
              )
                return null
              return (
                <Button
                  className="soft flex-col !gap-0"
                  key={m}
                  onClick={() => select({ hall: h.id, start: n, duration })}
                >
                  {t}
                  <small>{money(price(c, date, n, duration).total, currency)}</small>
                </Button>
              )
            }
            if (b && minutes(b.starts, zone) !== n) return null
            const width = b ? (Date.parse(b.ends) - Date.parse(b.starts)) / (step * 60000) : 1
            return (
              <button
                key={m}
                title={h.name + ' · ' + t + (b ? ' · ' + b.phone : '')}
                aria-label={h.name + ' ' + t + (b ? ' занято' : '')}
                disabled={!b && (closed || past)}
                className={
                  b
                    ? 'reservation ' + (flags.payments ? b.payment : '')
                    : closed
                      ? 'closed'
                      : past
                        ? 'past'
                        : 'free'
                }
                style={{ width: width * 42 }}
                onClick={() => select({ hall: h.id, start: n, booking: b })}
              >
                {b && (
                  <>
                    {t}
                    <small>{b.phone.slice(-4)}</small>
                  </>
                )}
              </button>
            )
          })
          return staff ? (
            <div key={h.id} className="track">
              {room}
              {slots}
            </div>
          ) : (
            <section key={h.id}>
              {room}
              <div className="flex flex-wrap gap-2 mt-4">
                {slots.some(Boolean) ? slots : 'Нет свободного времени'}
              </div>
            </section>
          )
        })}
      </div>
      {selection && (
        <BookingEditor
          business={data.business}
          biz={biz}
          selection={selection}
          day={date}
          halls={data.halls}
          close={() => select(undefined)}
          staff={staff}
          login={<Auth customer />}
        />
      )}
    </>
  )
}
