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
  const validPhone = !phone || /^\+\d{10,15}$/.test(phone)
  const { data, error, isLoading } = useApi<Quote[]>('preview', input, validPhone)
  const change = async (action: 'payment' | 'refund' | 'cancel' | 'remaining' | 'status') => {
    await save(action === 'remaining' ? 'cancel' : action, {
      biz,
      id: b?.id,
      ...(action === 'status' ? { status: b?.status === 'arrived' ? 'confirmed' : 'arrived' } : {}),
      ...(action === 'remaining' ? { scope: 'remaining' } : {}),
    })
    close()
  }
  const conflicts = data?.filter((x) => x.busy)
  const [done, finish] = useState<ReactNode>()
  const summary = data && (
    <div
      role="status"
      className="grid gap-2 border-y border-zinc-200 py-3 motion-safe:transition-opacity starting:opacity-0"
    >
      <strong>
        {halls.find((h) => h.id === hall)?.name} · {clock(start)}–{clock(start + duration)}
      </strong>
      <div className="max-h-40 overflow-auto">
        {data.map((x) => (
          <div key={x.date} className="flex justify-between gap-2 py-1">
            <span>{formatDay(x.date)}</span>
            <strong className={x.busy ? 'text-red-800' : ''}>
              {x.busy ? 'Уже занято' : money(x.quote.total, currency)}
            </strong>
          </div>
        ))}
      </div>
      {conflicts?.length ? (
        <p>Выберите другое время или зал.</p>
      ) : (
        count > 1 && (
          <strong>
            Всего за серию ·{' '}
            {money(
              data.reduce((s, x) => s + x.quote.total, 0),
              currency,
            )}
          </strong>
        )
      )}
      <p className="text-xs text-zinc-600">Часовой пояс · {zone}</p>
    </div>
  )
  return (
    <Modal
      saved={!!done}
      changed={
        !done &&
        (hall !== selection.hall ||
          date !== day ||
          start !== selection.start ||
          duration !==
            (b
              ? (Date.parse(b.ends) - Date.parse(b.starts)) / 60000
              : (selection.duration ?? 60)) ||
          kind !== (b?.quote.discount?.kind ?? 'percent'))
      }
      title={done ? 'Бронь подтверждена' : b ? 'Управление бронью' : 'Бронирование'}
      close={close}
    >
      {done ? (
        <>
          {done}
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
                        ? 'Оплата возвращена'
                        : 'Не оплачено'}
                  </>
                )}
                {' · '}
                {b.status === 'arrived' ? 'Пришёл' : 'Подтверждено'}
              </span>
              <div className="flex flex-wrap gap-2">
                <Action secondary run={() => change('status')}>
                  {b.status === 'arrived' ? 'Отменить отметку о приходе' : 'Отметить приход'}
                </Action>
                {flags.payments && (
                  <Action
                    confirmation={
                      b.payment === 'paid'
                        ? 'Отметить возврат оплаты? После этого можно перенести бронь и отметить оплату заново.'
                        : undefined
                    }
                    secondary
                    run={() => change(b.payment === 'paid' ? 'refund' : 'payment')}
                  >
                    {b.payment === 'paid' ? 'Вернуть оплату' : 'Отметить оплату'}
                  </Action>
                )}
                <Action confirmation="Отменить эту бронь?" secondary run={() => change('cancel')}>
                  Отменить бронь
                </Action>
                {flags.series && b.series && (
                  <Action
                    confirmation="Отменить эту и все следующие брони серии?"
                    secondary
                    run={() => change('remaining')}
                  >
                    Отменить эту и следующие
                  </Action>
                )}
              </div>
            </div>
          )}
          <label className="grid gap-1 min-w-0">
            Зал
            <Choice
              label="Зал"
              options={halls.map((h) => [h.id, h.name])}
              value={hall}
              onChange={setHall}
            />
          </label>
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
                type="tel"
                placeholder="+79990000002"
                aria-invalid={!validPhone}
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
              />
              {!validPhone && (
                <p role="alert">Введите + и от 10 до 15 цифр или оставьте поле пустым.</p>
              )}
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
            <Field
              label="Промокод"
              spellCheck={false}
              maxLength={40}
              value={promo}
              onChange={(e) => setPromo(e.target.value)}
            />
          )}
          {isLoading && <p role="status">Проверяем время и цену…</p>}
          {error && <p role="alert">{error.message}</p>}
          {summary}
          {!staff && (
            <p className="text-zinc-600">
              {cancelHours
                ? 'Отмена не позднее чем за ' + cancelHours + ' ч до начала.'
                : 'Отменить можно до начала аренды.'}
            </p>
          )}
          {!me?.phone ? (
            login
          ) : (
            <Action
              disabled={!data || !!conflicts?.length}
              run={async () => {
                try {
                  await save(b ? 'move' : 'book', {
                    ...input,
                    prices: data?.map((x) => x.quote.total),
                  })
                  finish(summary)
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
