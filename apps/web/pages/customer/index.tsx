import { formatDay, rowClass, panelClass, Action, Navigation, Button } from '../../shared/ui'
import { useState } from 'react'
import { useApi, save } from '../../shared/api'
import { useSession } from '../../entities/session'
import { money, localTime } from '../../entities/hall'
import { useCalendar } from '../../entities/booking'
import type { Booking } from '../../entities/booking'
import { Auth } from '../../features/auth'
import { Schedule } from '../../widgets/calendar'
export function Customer({ biz }: { biz: string }) {
  const [tab, T] = useState('book'),
    [offset, O] = useState(0)
  const { data: me } = useSession()
  const { data, error, pending, date, pick: D } = useCalendar(biz, true)
  const mine = useApi<
    (Booking & {
      name: string
      company: string
      zone: string
      currency: string
      cancelHours: number
      site: string
    })[]
  >('mine', { offset }, !!me?.phone && tab === 'mine')
  return (
    <>
      <h1 className="mb-6 mt-5 text-3xl font-semibold tracking-tight leading-[1.13] first-letter:uppercase md:text-4xl md:leading-[1.13]">
        {data?.business.name}
      </h1>
      <Navigation
        value={tab}
        select={T}
        items={[
          ['book', 'Выбрать зал'],
          ['mine', 'Мои брони'],
        ]}
      >
        <div className="mt-5">
          {pending && !data && <p role="status">Загружаем расписание…</p>}
          {error && <p role="alert">{error.message}</p>}
          {tab === 'book' && data && (
            <>
              <p className="mb-4">
                Выберите начало аренды. Цены указаны за выбранную длительность. Часовой пояс —{' '}
                {data.business.zone}.
              </p>
              <Schedule
                key={JSON.stringify(data.business.policy)}
                biz={biz}
                date={date}
                pending={pending}
                pick={D}
                data={data}
              />
            </>
          )}
          {tab === 'mine' &&
            (!me?.phone ? (
              <section className={panelClass + ' max-w-md'}>
                <h2 className="mb-4 text-lg font-semibold">Войдите, чтобы увидеть брони</h2>
                <Auth customer />
              </section>
            ) : (
              <section className={panelClass}>
                {mine.isLoading && <p role="status">Загружаем брони…</p>}
                {mine.error && <p role="alert">{mine.error.message}</p>}
                {mine.data?.length === 0 && 'Броней нет'}
                {mine.data?.map((b) => (
                  <div key={b.id} data-testid="customer-booking" className={rowClass}>
                    <strong>
                      {b.company} ·{' '}
                      {b.site &&
                        b.biz === biz &&
                        data?.business.policy.flags.locations &&
                        b.site + ' · '}{' '}
                      {b.name}
                    </strong>
                    <span>
                      {formatDay(localTime(b.zone, new Date(b.starts)).slice(0, 10))} ·{' '}
                      {localTime(b.zone, new Date(b.starts)).slice(11)}–
                      {localTime(b.zone, new Date(b.ends)).slice(11)} · {b.zone}
                    </span>
                    {money(b.quote.total, b.currency)}
                    {b.status === 'cancelled' ? (
                      'Отменено'
                    ) : Date.parse(b.starts) - b.cancelHours * 3600000 > Date.now() ? (
                      <Action
                        secondary
                        confirmation="Отменить эту бронь?"
                        run={() => save('change', { biz: b.biz, action: 'cancel', id: b.id })}
                      >
                        Отменить бронь
                      </Action>
                    ) : Date.parse(b.starts) > Date.now() ? (
                      'Отмена закрыта за ' + b.cancelHours + ' ч до начала'
                    ) : Date.parse(b.ends) > Date.now() ? (
                      'Идёт аренда'
                    ) : (
                      'Завершено'
                    )}
                  </div>
                ))}
                <Button disabled={!offset} onClick={() => O(offset - 50)}>
                  Назад
                </Button>
                <Button disabled={mine.data?.length !== 50} onClick={() => O(offset + 50)}>
                  Далее
                </Button>
              </section>
            ))}
        </div>
      </Navigation>
    </>
  )
}
