import { useState } from 'react'
import { useApi, save } from '../../shared/api'
import { useSession } from '../../entities/session'
import { now, money, clock, minutes } from '../../entities/hall'
import type { Booking, Calendar } from '../../entities/booking'
import { Action, Navigation, Button } from '../../shared/ui'
import { Auth } from '../../features/auth'
import { Schedule } from '../../widgets/calendar'
export function Customer({ biz }: { biz: string }) {
  const [date, D] = useState(now().slice(0, 10)),
    [tab, T] = useState('book'),
    [offset, O] = useState(0)
  const { data: me } = useSession()
  const { data, error } = useApi<Calendar>('calendar', { biz, date, public: true })
  const mine = useApi<(Booking & { name: string; company: string; site: string })[]>(
    'mine',
    { offset },
    !!me?.phone && tab === 'mine',
  )
  return (
    <>
      <h1>{data?.business.name}</h1>
      <Navigation
        value={tab}
        select={T}
        items={[
          ['book', 'Выбрать зал'],
          ['mine', 'Мои брони'],
        ]}
      />
      <div className="mt-5">
        {error && <p role="alert">{error.message}</p>}
        {tab === 'book' && data && (
          <>
            <p className="mb-4">
              Выберите начало аренды. Цены указаны за выбранную длительность, время московское.
            </p>
            <Schedule biz={biz} date={date} pick={D} data={data} />
          </>
        )}
        {tab === 'mine' &&
          (!me?.phone ? (
            <section>
              <Auth customer />
            </section>
          ) : (
            <section>
              {mine.error?.message}
              {mine.data?.length === 0 && 'Броней нет'}
              {mine.data?.map((b) => (
                <div key={b.id} className="row">
                  <strong>
                    {b.company} · {b.site} · {b.name}
                  </strong>
                  <span>
                    {new Date(b.starts).toLocaleDateString('ru-RU', { timeZone: 'Europe/Moscow' })}{' '}
                    · {clock(minutes(b.starts))}
                  </span>
                  {money(b.quote.total)}
                  {b.status === 'cancelled' ? (
                    'Отменено'
                  ) : Date.parse(b.starts) > Date.now() ? (
                    <Action
                      secondary
                      run={() => save('change', { biz: b.biz, action: 'cancel', id: b.id })}
                    >
                      Отменить бронь
                    </Action>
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
    </>
  )
}
