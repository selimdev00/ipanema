import { DatePicker, formatDay } from '../../shared/ui'
import {
  rowClass,
  panelClass,
  Action,
  Button,
  Field,
  Choice,
  Menu,
  Navigation,
  SaveForm,
} from '../../shared/ui'
import { PolicyEditor, type SettingsData } from '../../features/policy'
import { Subscriptions, type Hooks } from '../../features/subscriptions'
import { useCalendar } from '../../entities/booking'
import { useState } from 'react'
import { useApi, save, api, client } from '../../shared/api'
import { Auth } from '../../features/auth'
import { HallEditor } from '../../features/hall-editor'
import { Schedule } from '../../widgets/calendar'
import { useSession } from '../../entities/session'
import type { Booking, Calendar } from '../../entities/booking'
import { today, localTime, unit, plus, clock, money, type Hall } from '../../entities/hall'
type Details = Hooks & {
  settings: SettingsData
  promos: { code: string; until: string; discount: { kind: string; value: number } }[]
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
  const [org, O] = useState(''),
    [selectedTab, T] = useState('day'),
    [edit, E] = useState<Hall | null>()
  const biz = org || me?.businesses[0]?.id || ''
  const { data, error: err, pending, date, pick: D } = useCalendar(biz)
  const flags = data?.business.policy.flags
  const items = tabs.filter(([id]) =>
    id === 'report' ? flags?.analytics : id === 'events' ? flags?.hooks : true,
  )

  const tab = items.some(([id]) => id === selectedTab) ? selectedTab : 'day'
  if (flags && tab !== selectedTab) T(tab)

  const {
    data: details,
    isLoading: loadingDetails,
    error: detailsError,
  } = useApi<Details>(
    'details',
    { biz },
    !!biz &&
      (['settings', 'report', 'events'].includes(tab) ||
        (tab === 'day' && !!flags?.payments && !flags.analytics)),
  )
  if (error || err) return <p role="alert">{(error || err)?.message}</p>
  if (isLoading || (biz && !data)) return <p role="status">Загрузка…</p>
  if (!me?.phone)
    return (
      <section className={panelClass + ' mx-auto mt-[8vh] max-w-md'}>
        <h1 className="mb-6 mt-5 text-3xl font-semibold tracking-tight leading-[1.13] first-letter:uppercase md:text-4xl md:leading-[1.13]">
          Вход в студию
        </h1>
        <p className="mb-6">Демо администратора. Для регистрации введите новый номер.</p>
        <Auth />
      </section>
    )
  const create = (
    <SaveForm
      title="Создать компанию"
      submit={async (form) => {
        const name = String(form.get('company')).trim()
        if (!name) throw Error('Введите название компании')
        const r = await api<{ id: string }>('create', { name })
        await client.invalidateQueries()
        D('')
        O(r.id)
        T('rooms')
      }}
    >
      <Field name="company" required maxLength={80} label="Название компании" />
    </SaveForm>
  )
  if (!biz)
    return (
      <section className={panelClass + ' mx-auto mt-10 max-w-md'}>
        <h1 className="text-2xl font-semibold">Новая студия</h1>
        <p className="my-4">
          Укажите название компании. Затем добавьте первый зал, часы работы и тариф.
        </p>
        {create}
      </section>
    )
  const link = '/b/' + biz
  return (
    <>
      <div className="flex flex-wrap gap-x-4 items-center justify-between mb-2">
        <Menu key={biz} title={data?.business.name ?? 'Компания'}>
          {me.businesses.map((b) => (
            <Button
              key={b.id}
              onClick={() => {
                T('day')
                O(b.id)
              }}
            >
              {b.name}
            </Button>
          ))}
          {create}
        </Menu>
        <a className="text-[#ad0062] font-medium" href={link} target="_blank" rel="noreferrer">
          Страница клиента ↗
        </a>
      </div>
      <Navigation items={items} value={tab} select={T}>
        {loadingDetails && <p role="status">Загружаем данные…</p>}
        {detailsError && <p role="alert">{detailsError.message}</p>}
        <h1 className="mb-6 mt-5 text-3xl font-semibold tracking-tight leading-[1.13] first-letter:uppercase md:text-4xl md:leading-[1.13]">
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
          <Schedule
            key={biz + JSON.stringify(data.business.policy)}
            biz={biz}
            data={data}
            date={date}
            pending={pending}
            pick={D}
            staff
          />
        )}
        {data && details && tab === 'day' && !flags?.analytics && (
          <Refunds data={data} details={details} />
        )}
        {data && tab === 'rooms' && (
          <>
            <Button variant="primary" className="mb-4" onClick={() => E(null)}>
              + Добавить зал
            </Button>
            <section className={panelClass}>
              {data.halls.map((h) => (
                <button
                  key={h.id}
                  className={rowClass + ' w-full hover:bg-stone-50'}
                  onClick={() => E(h)}
                >
                  <strong>{h.name}</strong>
                  {flags?.locations && <span>{data.sites.find((s) => s.id === h.site)?.name}</span>}
                  <span>
                    {clock(h.config.open)}–{clock(h.config.close)}
                  </span>
                  <b>
                    {h.config.base} {unit(data.business.currency)}/ч ›
                  </b>
                </button>
              ))}
              {!data.halls.length && 'Настройте часы работы и тариф для первого зала.'}
            </section>
            {edit !== undefined && (
              <HallEditor
                business={data.business}
                biz={biz}
                sites={data.sites}
                hall={edit ?? undefined}
                close={() => E(undefined)}
              />
            )}
          </>
        )}
        {data && details && flags?.analytics && tab === 'report' && (
          <Report key={biz} biz={biz} data={data} details={details} />
        )}
        {data && details && tab === 'settings' && (
          <Settings key={biz} biz={biz} data={data} details={details} />
        )}
        {flags?.hooks && details && tab === 'events' && (
          <Subscriptions key={biz} biz={biz} details={details} />
        )}
      </Navigation>
    </>
  )
}
type Props = { biz: string; data: Calendar; details: Details }
function Settings({ biz, data, details }: Props) {
  const [name, N] = useState(''),
    [code, C] = useState(''),
    [value, V] = useState(10),
    [kind, K] = useState('percent'),
    [until, U] = useState(plus(today(data.business.zone), 30))
  return (
    <div className="grid gap-5 md:grid-cols-2">
      <PolicyEditor
        key={
          JSON.stringify(details.settings.policy) +
          details.settings.zone +
          details.settings.currency
        }
        biz={biz}
        settings={details.settings}
      />
      {data.business.policy.flags.locations && (
        <section className={panelClass}>
          <h2 className="mb-3 text-lg font-semibold">Филиалы</h2>
          {data.sites.map((s) => (
            <p key={s.id}>{s.name}</p>
          ))}
          <SaveForm
            title="Добавить"
            submit={async () => {
              if (!name.trim()) throw Error('Введите название филиала')
              await save('admin', { biz, action: 'site', name })
              N('')
            }}
          >
            <Field
              label="Новый филиал"
              required
              maxLength={80}
              value={name}
              onChange={(e) => N(e.target.value)}
            />
          </SaveForm>
        </section>
      )}
      {data.business.policy.flags.discounts && (
        <section className={panelClass}>
          <h2 className="mb-3 text-lg font-semibold">Промокоды</h2>
          {details.promos.map((p) => (
            <p key={p.code}>
              {p.code} · {p.discount.value}
              {p.discount.kind === 'percent' ? '%' : ' ' + unit(data.business.currency)} до{' '}
              {formatDay(p.until)}
            </p>
          ))}
          <SaveForm
            title="Сохранить"
            submit={async () => {
              if (!code.trim()) throw Error('Введите промокод')
              await save('admin', { biz, action: 'promo', code, discount: { kind, value }, until })
              C('')
            }}
          >
            <Field
              label="Код"
              required
              spellCheck={false}
              maxLength={40}
              value={code}
              onChange={(e) => C(e.target.value)}
            />
            <Field
              type="number"
              label="Скидка"
              required
              min={1}
              max={kind === 'percent' ? 100 : 100000}
              value={value}
              onChange={(e) => V(+e.target.value)}
            />
            <label className="grid gap-1">
              Единицы
              <Choice
                label="Единицы"
                value={kind}
                onChange={K}
                options={[
                  ['percent', '%'],
                  ['fixed', unit(data.business.currency)],
                ]}
              />
            </label>
            <DatePicker
              label="Действует до"
              value={until}
              today={today(data.business.zone)}
              onChange={U}
            />
          </SaveForm>
        </section>
      )}
    </div>
  )
}
function Refunds({ data, details }: Pick<Props, 'data' | 'details'>) {
  const { id: biz, policy, zone, currency } = data.business
  if (!policy.flags.payments || !details.refunds.length) return null
  return (
    <section className="my-4">
      <h2 className="text-lg font-semibold">Возвраты за отменённые брони</h2>
      {details.refunds.map((b) => {
        const start = localTime(zone, new Date(b.starts))
        const label = [
          data.halls.find((h) => h.id === b.hall)?.name,
          formatDay(start.slice(0, 10)),
          start.slice(11),
          b.phone,
          money(b.quote.total, currency),
        ].join(' · ')
        return (
          <div key={b.id} className={rowClass}>
            <span>{label}</span>
            <Action
              confirmation={'Подтвердить возврат оплаты? ' + label}
              run={() => save('change', { biz, id: b.id, action: 'refunded' })}
            >
              Отметить возврат
            </Action>
          </div>
        )
      })}
    </section>
  )
}
function Report({ biz, data, details }: Props) {
  const [from, F] = useState(today(data.business.zone)),
    [to, T] = useState(plus(from, 6)),
    [site, S] = useState('all'),
    [hall, H] = useState('all')
  const invalid =
    to < from
      ? 'Дата окончания раньше начала. Измените период.'
      : to > plus(from, 365)
        ? 'Выберите период до года.'
        : ''
  const { data: report, error } = useApi<
    { name: string; site: string; id: string; revenue: string; used: string; available: string }[]
  >('report', { biz, from, to }, !invalid)
  const rows =
    report?.filter(
      (r) => (site === 'all' || r.site === site) && (hall === 'all' || r.id === hall),
    ) ?? []
  const total = (k: 'used' | 'available' | 'revenue') => rows.reduce((n, r) => n + Number(r[k]), 0)
  return (
    <section className={panelClass}>
      <div className="mb-5 grid items-end gap-3 min-[370px]:grid-cols-2 md:grid-cols-[9.5rem_9.5rem_minmax(0,1fr)_minmax(0,1fr)] lg:grid-cols-[10rem_10rem_minmax(0,1fr)_minmax(0,1fr)] max-w-4xl">
        <DatePicker label="С" value={from} today={today(data.business.zone)} onChange={F} />
        <DatePicker label="По" value={to} today={today(data.business.zone)} onChange={T} />
        {data.business.policy.flags.locations && (
          <label className="grid gap-1 min-w-0">
            Филиал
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
          </label>
        )}
        <label className="grid gap-1 min-w-0">
          Зал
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
        </label>
      </div>
      {invalid ? (
        <p role="alert">{invalid}</p>
      ) : error ? (
        <p role="alert">{error.message}</p>
      ) : !report ? (
        <p role="status">Загружаем отчёт…</p>
      ) : !rows.length ? (
        <p>Нет залов для выбранных фильтров.</p>
      ) : (
        <>
          <h2 className="mb-3 text-lg font-semibold">
            Выручка {money(total('revenue'), data.business.currency)} · Загрузка{' '}
            {total('available')
              ? Math.round((total('used') * 100) / total('available')) + '%'
              : '—'}
          </h2>
          <p>Поступления за вычетом возвратов. Загрузка рассчитана по текущему расписанию.</p>
        </>
      )}
      <Refunds data={data} details={details} />
      {rows.map((r) => (
        <div
          className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(2rem,1fr)_3rem] items-center gap-2 border-b border-zinc-100 py-3 text-right max-sm:text-xs [&>b]:text-left [&>meter]:w-full"
          key={r.id}
        >
          <b>{r.name}</b>
          <span>{money(+r.revenue, data.business.currency)}</span>
          <meter
            className="h-2 appearance-none rounded-full bg-zinc-100 [&::-webkit-meter-bar]:border-0 [&::-webkit-meter-bar]:bg-zinc-100 [&::-webkit-meter-optimum-value]:bg-[#b60068] [&::-moz-meter-bar]:bg-[#b60068]"
            aria-label={'Загрузка · ' + r.name}
            min={0}
            max={+r.available || 1}
            value={+r.used}
          />
          <span>{+r.available ? Math.round((+r.used * 100) / +r.available) + '%' : '—'}</span>
        </div>
      ))}
    </section>
  )
}
