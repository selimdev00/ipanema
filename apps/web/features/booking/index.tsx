import { DatePicker, formatDay } from '../../shared/ui'
import { useState } from 'react'
import { useApi, save, client } from '../../shared/api'
import { Action, Choice, Field, Modal } from '../../shared/ui'
import { unit, today, money, times, minutes, clock, type Hall } from '../../entities/hall'
import type { Business, Selection } from '../../entities/booking'
import { useSession } from '../../entities/session'
import type { ReactNode } from 'react'
type Quote = { date: string; busy: boolean; quote: { total: number; raw: number } }
export function BookingEditor({
  biz,
  business,
  selection,
  halls,
  day,
  staff,
  login,
  close,
}: {
  biz: string
  business: Business
  selection: Selection
  halls: Hall[]
  day: string
  staff: boolean
  login: ReactNode
  close: () => void
}) {
  const {
    zone,
    currency,
    policy: { interval, flags, repeatWeeks, maxCount, cancelHours },
  } = business
  const b = selection.booking
  const { data: me } = useSession()
  const [hall, setHall] = useState(selection.hall),
    [date, setDate] = useState(day),
    [start, setStart] = useState(selection.start),
    [duration, setDuration] = useState(
      b ? (Date.parse(b.ends) - Date.parse(b.starts)) / 60000 : (selection.duration ?? 60),
    )
  const [phone, setPhone] = useState(b?.phone ?? ''),
    [promo, setPromo] = useState(''),
    [count, setCount] = useState(1),
    [off, setOff] = useState(flags.discounts ? (b?.quote.discount?.value ?? 0) : 0),
    [kind, setKind] = useState(b?.quote.discount?.kind ?? 'percent')
  const input = {
    biz,
    hall,
    date,
    start,
    duration,
    promo: flags.discounts ? promo : undefined,
    count,
    phone: staff && phone ? phone : undefined,
    id: b?.id,
    discount: off ? { kind, value: off } : undefined,
  }
  const { data, error } = useApi<Quote[]>('preview', input, !phone || /^\+\d{10,15}$/.test(phone))
  const change = async (action: string) => {
    await save('change', { biz, id: b?.id, action })
    close()
  }
  const conflicts = data?.filter((x) => x.busy)
  const [done, finish] = useState(false)
  return (
    <Modal
      title={done ? 'Бронь подтверждена' : b ? 'Управление бронью' : 'Бронирование'}
      close={close}
    >
      {done ? (
        <>
          <p>
            {halls.find((h) => h.id === hall)?.name} · {formatDay(date)} · {clock(start)}–
            {clock(start + duration)}
          </p>
          <Action run={async () => close()}>Готово</Action>
        </>
      ) : (
        <>
          {b && (
            <div className="grid gap-2 rounded-xl bg-stone-100 p-3">
              <strong>
                {b.phone} · {money(b.quote.total, currency)}
              </strong>
              <span>
                {clock(minutes(b.starts, zone))}
                {flags.payments && (
                  <>
                    {' · '}
                    {b.payment === 'paid'
                      ? 'Оплачено'
                      : b.payment === 'refunded'
                        ? 'Возврат'
                        : 'Не оплачено'}
                  </>
                )}
                {' · '}
                {b.status === 'arrived' ? 'Пришёл' : 'Подтверждено'}
              </span>
              <div className="flex flex-wrap gap-2">
                {flags.payments && b.payment !== 'refunded' && (
                  <Action secondary run={() => change(b.payment === 'paid' ? 'refunded' : 'paid')}>
                    {b.payment === 'paid' ? 'Вернуть оплату' : 'Отметить оплату'}
                  </Action>
                )}
                <Action secondary run={() => change('cancel')}>
                  Отменить бронь
                </Action>
                {flags.series && b.series && (
                  <Action secondary run={() => change('remaining')}>
                    Отменить эту и следующие
                  </Action>
                )}
              </div>
            </div>
          )}
          <Choice
            label="Зал"
            options={halls.map((h) => [h.id, h.name])}
            value={hall}
            onChange={setHall}
          />
          <DatePicker label="Дата" value={date} today={today(zone)} onChange={setDate} />
          <div className="grid grid-cols-2 gap-3">
            <label className="min-w-0">
              Начало
              <Choice
                label="Начало"
                options={times(0, 1440 - interval, interval)}
                value={String(start)}
                onChange={(s) => setStart(+s)}
              />
            </label>
            <label className="min-w-0">
              Длительность
              <Choice
                label="Длительность"
                options={times(interval, 1440, interval)}
                value={String(duration)}
                onChange={(s) => setDuration(+s)}
              />
            </label>
          </div>
          {staff && !b && (
            <>
              <Field
                label="Телефон клиента · пусто для себя"
                placeholder="+79990000002"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
              />
              {flags.series && maxCount > 1 && (
                <Field
                  label={'Число броней · интервал в неделях — ' + repeatWeeks}
                  type="number"
                  min={1}
                  max={maxCount}
                  value={count}
                  onChange={(e) => setCount(+e.target.value)}
                />
              )}
            </>
          )}
          {flags.discounts && staff && (
            <div className="flex items-end gap-2">
              <Field
                type="number"
                min={0}
                label="Скидка"
                value={off}
                onChange={(e) => setOff(+e.target.value)}
              />
              <Choice
                value={kind}
                options={[
                  ['percent', '%'],
                  ['fixed', unit(currency)],
                ]}
                label="Тип скидки"
                onChange={setKind}
              />
            </div>
          )}
          {flags.discounts && (
            <Field label="Промокод" value={promo} onChange={(e) => setPromo(e.target.value)} />
          )}
          <p>
            Время · {zone}.{' '}
            {!staff &&
              (cancelHours
                ? 'Отмена не позднее чем за ' + cancelHours + ' ч до начала.'
                : 'Отменить можно до начала аренды.')}
          </p>
          {error && <p role="alert">{error.message}</p>}
          {data && (
            <div>
              {data.map((x) => (
                <div key={x.date} className="flex justify-between">
                  <span>{formatDay(x.date)}</span>
                  <strong>{x.busy ? 'Уже занято' : money(x.quote.total, currency)}</strong>
                </div>
              ))}
              {count > 1 && (
                <b>
                  Всего{' '}
                  {money(
                    data.reduce((s, x) => s + x.quote.total, 0),
                    currency,
                  )}
                </b>
              )}
            </div>
          )}
          {!me?.phone ? (
            login
          ) : (
            <Action
              disabled={!data || !!conflicts?.length}
              run={async () => {
                try {
                  await save('book', { ...input, prices: data?.map((x) => x.quote.total) })
                  finish(true)
                } catch (e) {
                  await client.invalidateQueries()
                  throw e
                }
              }}
            >
              {b ? 'Перенести' : 'Подтвердить бронь'}
            </Action>
          )}
        </>
      )}
    </Modal>
  )
}
