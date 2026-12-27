import { useState } from 'react'
import { useApi, save, api, client } from '../../shared/api'
import { Action, Button, Field, Choice, Menu, Navigation } from '../../shared/ui'
import { Auth } from '../../features/auth'
import { HallEditor } from '../../features/hall-editor'
import { Schedule } from '../../widgets/calendar'
import { useSession } from '../../entities/session'
import type { Booking, Calendar } from '../../entities/booking'
import { now, plus, clock, money, type Hall } from '../../entities/hall'
type Details = {
  settings: { enabled: boolean; secret: string }
  promos: { code: string; until: string; discount: { kind: string; value: number } }[]
  events: {
    id: string
    body: { type: string; id: string }
    attempts: number
    delivered: string
    error: string
  }[]
  refunds: Booking[]
}
const tabs: [string, string][] = [
  ['day', 'Расписание'],
  ['rooms', 'Залы и тарифы'],
  ['report', 'Аналитика'],
  ['settings', 'Настройки'],
  ['events', 'Интеграции'],
]
export function Admin() {
  const { data: me, isLoading, error } = useSession()
  const [name, N] = useState(''),
    [org, O] = useState(''),
    [tab, T] = useState('day'),
    [date, D] = useState(now().slice(0, 10)),
    [edit, E] = useState<Hall | null>()
  const biz = org || me?.businesses[0]?.id || ''
  const { data, error: err } = useApi<Calendar>('calendar', { biz, date }, !!biz)
  const details = useApi<Details>(
    'details',
    { biz },
    !!biz && ['settings', 'report', 'events'].includes(tab),
  ).data
  if (error || err) return <p role="alert">{(error || err)?.message}</p>
  if (isLoading) return <p>Загрузка…</p>
  if (!me?.phone)
    return (
      <section className="mx-auto mt-[8vh] max-w-md">
        <h1>Вход в студию</h1>
        <p className="mb-6">Демо администратора. Для регистрации введите новый номер.</p>
        <Auth />
      </section>
    )
  const create = (
    <div className="grid gap-3">
      <Field label="Название компании" value={name} onChange={(e) => N(e.target.value)} />
      <Action
        run={async () => {
          const r = await api<{ id: string }>('create', { name })
          await client.invalidateQueries()
          O(r.id)
          T('rooms')
          N('')
        }}
      >
        Создать компанию
      </Action>
    </div>
  )
  if (!biz) return <section>{create}</section>
  const link = '/b/' + biz
  return (
    <>
      <div className="flex flex-wrap gap-4 items-center justify-between mb-4">
        <Menu title={data?.business.name ?? 'Компания'}>
          {me.businesses.map((b) => (
            <Button key={b.id} onClick={() => O(b.id)}>
              {b.name}
            </Button>
          ))}
          {create}
        </Menu>
        <a href={link} target="_blank" rel="noreferrer">
          Страница клиента ↗
        </a>
      </div>
      <Navigation items={tabs} value={tab} select={T} />
      <h1>
        {tab === 'day'
          ? new Date(date).toLocaleDateString('ru-RU', {
              weekday: 'long',
              day: 'numeric',
              month: 'long',
              timeZone: 'UTC',
            })
          : tabs.find((t) => t[0] === tab)?.[1]}
      </h1>
      {data && tab === 'day' && (
        <Schedule key={biz} biz={biz} data={data} date={date} pick={D} staff />
      )}
      {data && tab === 'rooms' && (
        <>
          <Button className="primary mb-4" onClick={() => E(null)}>
            + Добавить зал
          </Button>
          <section>
            {data.halls.map((h) => (
              <button key={h.id} className="row w-full hover:bg-stone-50" onClick={() => E(h)}>
                <strong>{h.name}</strong>
                <span>{data.sites.find((s) => s.id === h.site)?.name}</span>
                <span>
                  {clock(h.config.open)}–{clock(h.config.close)}
                </span>
                <b>{h.config.base} ₽/ч ›</b>
              </button>
            ))}
            {!data.halls.length && 'Настройте часы работы и тариф для первого зала.'}
          </section>
          {edit !== undefined && (
            <HallEditor
              biz={biz}
              sites={data.sites}
              hall={edit ?? undefined}
              close={() => E(undefined)}
            />
          )}
        </>
      )}
      {data && details && tab === 'report' && <Report biz={biz} data={data} details={details} />}
      {data && details && tab === 'settings' && (
        <Settings biz={biz} data={data} details={details} />
      )}
      {details && tab === 'events' && (
        <section>
          <h2>Учебная CRM</h2>
          <p>POST /api/v1/incoming · Bearer</p>
          <code className="break-all">{details.settings.secret}</code>
          <div className="my-4">
            <Action
              run={() =>
                save('admin', { action: 'hooks', biz, enabled: !details.settings.enabled })
              }
            >
              {details.settings.enabled ? 'Отключить интеграцию' : 'Включить интеграцию'}
            </Action>
          </div>
          {!details.events.length && <p>Создайте бронь, чтобы увидеть исходящее событие.</p>}
          {details.events.map((e) => (
            <div key={e.id} className="row">
              <b>{e.body.type}</b>
              <code>{e.body.id.slice(0, 8)}</code>
              <span>{e.delivered ? 'Доставлено' : e.error || 'В очереди'}</span>
              {e.attempts >= 5 && (
                <Action run={() => save('admin', { biz, action: 'retry', id: e.id })}>
                  Повторить
                </Action>
              )}
            </div>
          ))}
        </section>
      )}
    </>
  )
}
type Props = { biz: string; data: Calendar; details: Details }
function Settings({ biz, data, details }: Props) {
  const [name, N] = useState(''),
    [code, C] = useState(''),
    [value, V] = useState(10),
    [kind, K] = useState('percent'),
    [until, U] = useState(plus(now().slice(0, 10), 30))
  return (
    <div className="grid gap-5 md:grid-cols-2">
      <section>
        <h2>Филиалы</h2>
        {data.sites.map((s) => (
          <p key={s.id}>{s.name}</p>
        ))}
        <div className="grid gap-3 mt-4">
          <Field label="Новый филиал" value={name} onChange={(e) => N(e.target.value)} />
          <Action
            run={async () => {
              await save('admin', { biz, action: 'site', name })
              N('')
            }}
          >
            Добавить
          </Action>
        </div>
      </section>
      <section>
        <h2>Промокоды</h2>
        {details.promos.map((p) => (
          <p key={p.code}>
            {p.code} · {p.discount.value}
            {p.discount.kind === 'percent' ? '%' : ' ₽'} до {p.until}
          </p>
        ))}
        <div className="grid gap-3 mt-4">
          <Field label="Код" value={code} onChange={(e) => C(e.target.value)} />
          <Field type="number" label="Скидка" value={value} onChange={(e) => V(+e.target.value)} />
          <Choice
            label="Единицы"
            value={kind}
            onChange={K}
            options={[
              ['percent', '%'],
              ['fixed', '₽'],
            ]}
          />
          <Field
            type="date"
            label="Действует до"
            value={until}
            onChange={(e) => U(e.target.value)}
          />
          <Action
            run={async () => {
              await save('admin', { biz, action: 'promo', code, discount: { kind, value }, until })
              C('')
            }}
          >
            Сохранить
          </Action>
        </div>
      </section>
    </div>
  )
}
function Report({ biz, data, details }: Props) {
  const [from, F] = useState(now().slice(0, 10)),
    [to, T] = useState(plus(from, 6)),
    [site, S] = useState('all'),
    [hall, H] = useState('all')
  const { data: report, error } = useApi<
    { name: string; site: string; id: string; revenue: string; used: string; available: string }[]
  >('report', { biz, from, to })
  const rows =
    report?.filter(
      (r) => (site === 'all' || r.site === site) && (hall === 'all' || r.id === hall),
    ) ?? []
  const total = (k: 'used' | 'available' | 'revenue') => rows.reduce((n, r) => n + Number(r[k]), 0)
  return (
    <section>
      <div className="toolbar">
        <Field label="С" type="date" value={from} onChange={(e) => F(e.target.value)} />
        <Field label="По" type="date" value={to} onChange={(e) => T(e.target.value)} />
        <Choice
          label="Филиал"
          value={site}
          onChange={(s) => {
            S(s)
            H('all')
          }}
          options={[
            ['all', 'Все филиалы'],
            ...data.sites.map((s) => [s.id, s.name] as [string, string]),
          ]}
        />
        <Choice
          label="Зал"
          value={hall}
          onChange={H}
          options={[
            ['all', 'Все залы'],
            ...data.halls
              .filter((h) => site === 'all' || site === h.site)
              .map((s) => [s.id, s.name] as [string, string]),
          ]}
        />
      </div>
      {error ? (
        <p role="alert">{error.message}</p>
      ) : (
        <>
          <h2>
            Выручка {money(total('revenue'))} · Загрузка{' '}
            {total('available')
              ? Math.round((total('used') * 100) / total('available')) + '%'
              : '—'}
          </h2>
          <p>Поступления за вычетом возвратов. Загрузка рассчитана по текущему расписанию.</p>
        </>
      )}
      {details.refunds.map((b) => (
        <div className="row" key={b.id}>
          Возврат · {b.phone} · {money(b.quote.total)}
          <Action run={() => save('change', { biz, id: b.id, action: 'refunded' })}>
            Отметить возврат
          </Action>
        </div>
      ))}
      {rows.map((r) => (
        <div className="row" key={r.id}>
          <b>{r.name}</b>
          <span>{money(+r.revenue)}</span>
          <meter min={0} max={+r.available || 1} value={+r.used} />
          <span>{+r.available ? Math.round((+r.used * 100) / +r.available) + '%' : '—'}</span>
        </div>
      ))}
    </section>
  )
}
