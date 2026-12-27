import { DatePicker } from '../../shared/ui'
import { toolbarClass, Button, Choice } from '../../shared/ui'
import { Auth } from '../../features/auth'
import { useState } from 'react'
import { ChevronLeft, ChevronRight, Plus } from 'lucide-react'
import { localTime, minutes, money, plus, times } from '../../entities/hall'
import type { Calendar, Selection } from '../../entities/booking'
import { BookingEditor } from '../../features/booking'
import { price } from '../../../../packages/domain/pricing'
const track = 'flex w-max min-w-full items-stretch border-b border-[#ebebed] [&>*]:flex-none'
const hallLabel =
  'sticky left-0 z-2 w-[122px] px-3.5 py-2 shadow-[1px_0_#dedde0] max-[601px]:w-[82px] max-[601px]:px-2'
const booking = 'my-1 rounded-md font-[650] hover:brightness-94 '
export function Schedule({
  biz,
  data,
  date,
  pick,
  staff = false,
  pending,
}: {
  biz: string
  data: Calendar
  date: string
  pick: (v: string) => void
  staff?: boolean
  pending: boolean
}) {
  const [site, set] = useState('all'),
    [selection, select] = useState<Selection>(),
    [duration, len] = useState(60)
  const {
    zone,
    currency,
    policy: { interval, flags },
  } = data.business
  if (site !== 'all' && (!flags.locations || !data.sites.some((s) => s.id === site))) set('all')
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
  // Shorter opening hours must not hide existing reservations or shift later columns.
  const start =
      Math.floor(
        Math.min(480, ...halls.map((h) => h.config.open), ...reservations.map((r) => r.from)) /
          interval,
      ) * interval,
    end = Math.max(1320, ...halls.map((h) => h.config.close), ...reservations.map((r) => r.to))
  const now = localTime(zone),
    today = now.slice(0, 10)
  const slotsForDay = times(start, end - 1, step)
  return (
    <>
      <div className={toolbarClass}>
        <div className="flex items-center gap-1">
          <Button aria-label="Назад" onClick={() => pick(plus(date, -1))}>
            <ChevronLeft size={17} />
          </Button>
          <DatePicker compact label="Дата" value={date} today={today} onChange={pick} />
          <Button aria-label="Вперёд" onClick={() => pick(plus(date, 1))}>
            <ChevronRight size={17} />
          </Button>
          <Button variant="soft" onClick={() => pick(today)}>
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
            variant="primary"
            disabled={pending}
            className="md:ml-auto"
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
      {pending ? (
        <p role="status">Загружаем расписание…</p>
      ) : (
        !halls.length && (
          <p>
            {site !== 'all'
              ? 'В этом филиале нет залов. Выберите другой филиал.'
              : staff
                ? 'Залов пока нет. Добавьте первый зал в разделе «Залы и тарифы».'
                : 'Сейчас нет залов для бронирования.'}
          </p>
        )
      )}
      {!pending && halls.length > 0 && (
        <div
          key={date}
          className={
            staff
              ? 'motion-safe:transition-opacity starting:opacity-0 scroll-pt-12 scroll-pl-[122px] max-[601px]:scroll-pl-[82px] max-h-[68vh] overflow-auto rounded-md border border-[#dedde0] bg-white [scrollbar-color:#a69fa4_#ededee] max-[601px]:max-h-[59vh]'
              : 'grid gap-x-10 gap-y-7 lg:grid-cols-2 motion-safe:transition-opacity starting:opacity-0'
          }
        >
          {staff && (
            <div
              data-testid="calendar-track"
              className={track + ' sticky top-0 z-4 bg-[#f2f2f4] text-xs'}
            >
              <b className={hallLabel + ' bg-[#f2f2f4]'}>Залы · {halls.length}</b>
              {slotsForDay.map(([m, t], i) => (
                <span className="w-[42px] px-[3px] py-2" key={m}>
                  {step === 60 || i % 2 === 0 ? t : ''}
                </span>
              ))}
            </div>
          )}
          {halls.map((h) => {
            const c = h.config,
              bookings = reservations.filter((r) => r.booking.hall === h.id),
              open = c.days.includes(new Date(date).getUTCDay())
            const room = (
              <b
                className={
                  staff
                    ? hallLabel + ' bg-white [&_small]:text-[#595960]'
                    : 'flex items-baseline gap-2 text-lg font-semibold'
                }
              >
                {h.name}
                {flags.locations && (
                  <small className="block text-xs font-normal text-zinc-600">
                    {data.sites.find((s) => s.id === h.site)?.name}
                  </small>
                )}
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
                const amount = money(price(c, date, n, duration).total, currency)
                return (
                  <Button
                    variant="soft"
                    aria-label={h.name + ' · ' + t + ' · ' + amount}
                    className="flex-col gap-0! px-1! hover:text-[#930054] border border-transparent hover:border-[#ed008b]"
                    key={m}
                    onClick={() => select({ hall: h.id, start: n, duration })}
                  >
                    {t}
                    <small className="block text-xs font-normal text-zinc-600">{amount}</small>
                  </Button>
                )
              }
              if (b && minutes(b.starts, zone) !== n) return null
              const width = b ? (Date.parse(b.ends) - Date.parse(b.starts)) / (step * 60000) : 1
              return (
                <button
                  key={m}
                  title={h.name + ' · ' + t + (b ? ' · ' + b.phone : '')}
                  aria-label={
                    h.name +
                    ' ' +
                    t +
                    (b
                      ? ' занято ' +
                        b.phone +
                        (flags.payments && b.payment === 'paid' ? ' оплачено' : '')
                      : closed
                        ? ' закрыто'
                        : past
                          ? ' прошло'
                          : ' свободно')
                  }
                  disabled={!b && (closed || past)}
                  data-testid={b ? 'reservation' : undefined}
                  data-slots={width}
                  className={
                    'min-w-[42px] min-h-11 text-xs focus-visible:outline-offset-[-3px]! motion-safe:transition-colors ' +
                    (!b ? 'w-[42px] border-r border-[#ececef] odd:border-r-[#dedee1] ' : '') +
                    (b
                      ? booking +
                        (flags.payments && b.payment === 'paid'
                          ? 'bg-[#c9ebda] text-[#105347] shadow-[inset_3px_0_#278866]'
                          : 'bg-[#ffe4cd] text-[#843c1a] shadow-[inset_3px_0_#dd804b]')
                      : closed
                        ? 'bg-[repeating-linear-gradient(130deg,#f5f5f6,#f5f5f6_4px,#eaeaec_4px,#eaeaec_6px)]'
                        : past
                          ? 'bg-[#f8f8fa]'
                          : "hover:bg-[#ffdaef] focus-visible:bg-[#ffdaef] hover:after:content-['+'] hover:after:text-xl")
                  }
                  onClick={() => select({ hall: h.id, start: n, booking: b })}
                >
                  {b && (
                    <>
                      {/* One fixed-width column per interval keeps the timeline aligned at any duration. */}
                      <span aria-hidden="true" className="grid grid-flow-col auto-cols-[42px]">
                        {Array.from({ length: width }, (_, index) => (
                          <span key={index} />
                        ))}
                      </span>
                      {t}
                      <small className="block text-xs font-normal text-zinc-600">
                        {b.phone?.slice(-4)}
                      </small>
                    </>
                  )}
                </button>
              )
            })
            return staff ? (
              <div key={h.id} data-testid="calendar-track" className={track}>
                {room}
                {slots}
              </div>
            ) : (
              <section key={h.id}>
                {room}
                <div className="grid grid-cols-[repeat(auto-fill,minmax(4.5rem,1fr))] gap-2 mt-2">
                  {slots.some(Boolean) ? (
                    slots
                  ) : (
                    <p className="col-span-full text-zinc-600">Нет свободного времени</p>
                  )}
                </div>
              </section>
            )
          })}
        </div>
      )}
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
