import { useState } from 'react'
import { ChevronLeft, ChevronRight, Plus } from 'lucide-react'
import { Button, Field, Choice } from '../../shared/ui'
import { now, minutes, money, plus, times } from '../../entities/hall'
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
  const halls = data.halls.filter((h) => site === 'all' || h.site === site)
  const start = Math.min(480, ...halls.map((h) => h.config.open)),
    end = Math.max(1320, ...halls.map((h) => h.config.close))
  const today = now().slice(0, 10)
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
        <Choice
          label="Филиал"
          value={site}
          onChange={set}
          options={[
            ['all', 'Все филиалы'],
            ...data.sites.map((s) => [s.id, s.name] as [string, string]),
          ]}
        />
        {!staff && (
          <Choice
            label="Длительность"
            value={String(duration)}
            options={times(30, 720).map(([v]) => [v, v + ' мин'])}
            onChange={(s) => len(+s)}
          />
        )}
        {staff && halls.length > 0 && (
          <Button
            className="primary md:ml-auto"
            onClick={() => select({ hall: halls[0].id, start: halls[0].config.open })}
          >
            <Plus size={16} />
            Бронь
          </Button>
        )}
      </div>
      {staff && (
        <div className="flex flex-wrap gap-4 mb-4 text-xs text-stone-600">
          <span>Время МСК</span>
          <span>○ Свободно</span>
          <span className="text-teal-800">● Оплачено</span>
          <span className="text-orange-800">● Без оплаты</span>
          <span>▧ Закрыто</span>
        </div>
      )}
      {!halls.length && <p>Залов пока нет. Добавьте первый зал в разделе «Залы и тарифы».</p>}
      <div className={staff ? 'timeline' : 'grid gap-4 md:grid-cols-2'}>
        {staff && (
          <div className="track head">
            <b>Залы · {halls.length}</b>
            {times(start, end - 30).map(([m, t], i) => (
              <span key={m}>{i % 2 === 0 ? t : ''}</span>
            ))}
          </div>
        )}
        {halls.map((h) => {
          const c = h.config,
            bookings = data.bookings.filter((b) => b.hall === h.id),
            open = c.days.includes(new Date(date).getUTCDay())
          const room = (
            <b>
              {h.name}
              <small>{data.sites.find((s) => s.id === h.site)?.name}</small>
            </b>
          )
          const slots = times(start, end - 30).map(([m, t]) => {
            const n = +m,
              closed = !open || n < c.open || n >= c.close,
              past = date < today || (date === today && t <= now().slice(11, 16))
            const b = bookings.find(
              (b) =>
                minutes(b.starts) <= n &&
                minutes(b.starts) + (Date.parse(b.ends) - Date.parse(b.starts)) / 60000 > n,
            )
            if (!staff) {
              if (
                closed ||
                past ||
                n + duration > c.close ||
                bookings.some(
                  (b) =>
                    minutes(b.starts) < n + duration &&
                    minutes(b.starts) + (Date.parse(b.ends) - Date.parse(b.starts)) / 60000 > n,
                )
              )
                return null
              return (
                <Button
                  className="soft flex-col !gap-0"
                  key={m}
                  onClick={() => select({ hall: h.id, start: n, duration })}
                >
                  {t}
                  <small>{money(price(c, date, n, duration).total)}</small>
                </Button>
              )
            }
            if (b && minutes(b.starts) !== n) return null
            const width = b ? (Date.parse(b.ends) - Date.parse(b.starts)) / 1800000 : 1
            return (
              <button
                key={m}
                title={h.name + ' · ' + t + (b ? ' · ' + b.phone : '')}
                aria-label={h.name + ' ' + t + (b ? ' занято' : '')}
                disabled={!b && (closed || past)}
                className={
                  b ? 'reservation ' + b.payment : closed ? 'closed' : past ? 'past' : 'free'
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
          biz={biz}
          selection={selection}
          day={date}
          halls={data.halls}
          close={() => select(undefined)}
          staff={staff}
        />
      )}
    </>
  )
}
