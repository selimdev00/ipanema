import { useState } from 'react'
import { useApi, save, client } from '../../shared/api'
import { Action, Choice, Field, Modal } from '../../shared/ui'
import { money, times, minutes, clock, type Hall } from '../../entities/hall'
import type { Selection } from '../../entities/booking'
import { useSession } from '../../entities/session'
import { Auth } from '../auth'
type Quote = { date: string; busy: boolean; quote: { total: number; raw: number } }
export function BookingEditor({
  biz,
  selection,
  halls,
  day,
  staff,
  close,
}: {
  biz: string
  selection: Selection
  halls: Hall[]
  day: string
  staff: boolean
  close: () => void
}) {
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
    [off, setOff] = useState(b?.quote.discount?.value ?? 0),
    [kind, setKind] = useState(b?.quote.discount?.kind ?? 'percent')
  const input = {
    biz,
    hall,
    date,
    start,
    duration,
    promo,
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
            {halls.find((h) => h.id === hall)?.name} · {date} · {clock(start)}–
            {clock(start + duration)}
          </p>
          <Action run={async () => close()}>Готово</Action>
        </>
      ) : (
        <>
          {b && (
            <div className="grid gap-2 rounded-xl bg-stone-100 p-3">
              <strong>
                {b.phone} · {money(b.quote.total)}
              </strong>
              <span>
                {clock(minutes(b.starts))} ·{' '}
                {b.payment === 'paid'
                  ? 'Оплачено'
                  : b.payment === 'refunded'
                    ? 'Возврат'
                    : 'Не оплачено'}{' '}
                · {b.status === 'arrived' ? 'Пришёл' : 'Подтверждено'}
              </span>
              <div className="flex flex-wrap gap-2">
                {b.payment !== 'refunded' && (
                  <Action secondary run={() => change(b.payment === 'paid' ? 'refunded' : 'paid')}>
                    {b.payment === 'paid' ? 'Вернуть оплату' : 'Отметить оплату'}
                  </Action>
                )}
                <Action secondary run={() => change('cancel')}>
                  Отменить бронь
                </Action>
                {b.series && (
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
          <Field label="Дата" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          <div className="grid grid-cols-2 gap-3">
            <label>
              Начало
              <Choice
                label="Начало"
                options={times(0, 1410)}
                value={String(start)}
                onChange={(s) => setStart(+s)}
              />
            </label>
            <label>
              Длительность
              <Choice
                label="Длительность"
                options={times(30)}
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
              <Field
                label="Количество недель подряд"
                type="number"
                min={1}
                max={52}
                value={count}
                onChange={(e) => setCount(+e.target.value)}
              />
            </>
          )}
          {staff && (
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
                  ['fixed', '₽'],
                ]}
                label="Тип скидки"
                onChange={setKind}
              />
            </div>
          )}
          <Field label="Промокод" value={promo} onChange={(e) => setPromo(e.target.value)} />
          {error && <p role="alert">{error.message}</p>}
          {data && (
            <div>
              {data.map((x) => (
                <div key={x.date} className="flex justify-between">
                  <span>{x.date}</span>
                  <strong>{x.busy ? 'Уже занято' : money(x.quote.total)}</strong>
                </div>
              ))}
              {count > 1 && <b>Всего {money(data.reduce((s, x) => s + x.quote.total, 0))}</b>}
            </div>
          )}
          {!me?.phone ? (
            <Auth customer />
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
