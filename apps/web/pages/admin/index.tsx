import { DatePicker, formatDay } from '../../shared/ui'
import {
  rowClass,
  panelClass,
  Action,
  Button,
  Field,
  Choice,
  Menu,
  Modal,
  MenuItem,
  SectionMenu,
  Disclosure,
  Navigation,
  SaveForm,
} from '../../shared/ui'
import { PolicyEditor, type SettingsData } from '../../features/policy'
import { Subscriptions, type Hooks } from '../../features/subscriptions'
import { useCalendar } from '../../entities/booking'
import { useEffect, useState } from 'react'
import { useApi, save, api, client } from '../../shared/api'
import { Auth } from '../../features/auth'
import { HallEditor } from '../../features/hall-editor'
import { Schedule } from '../../widgets/calendar'
import { useSession } from '../../entities/session'
import type { Booking, Calendar } from '../../entities/booking'
import { today, localTime, unit, plus, clock, money, type Hall } from '../../entities/hall'
import { Directory, type Promo } from '../../features/directory'
type Details = Hooks & {
  settings: SettingsData
  promos: Promo[]
  refunds: Booking[]
}
const tabs: [string, string][] = [
  ['day', 'Расписание'],
  ['rooms', 'Залы и тарифы'],
  ['locations', 'Филиалы'],
  ['promotions', 'Промокоды'],
  ['report', 'Аналитика'],
  ['settings', 'Настройки'],
  ['events', 'Интеграции'],
]
const selectedCompany = () => new URLSearchParams(location.search).get('company') ?? ''
export function Admin() {
  const { data: me, isLoading, error } = useSession()
  const [creating, showCreate] = useState(false)
  const [org, O] = useState(selectedCompany),
    [selectedTab, select] = useState(() => location.hash.slice(1) || 'day'),
    [edit, E] = useState<Hall | null>()
  useEffect(() => {
    const sync = () => {
      O(selectedCompany())
      E(undefined)
      if (location.hash !== '#main') select(location.hash.slice(1) || 'day')
    }
    window.addEventListener('hashchange', sync)
    window.addEventListener('popstate', sync)
    return () => {
      window.removeEventListener('hashchange', sync)
      window.removeEventListener('popstate', sync)
    }
  }, [])
  function T(next: string) {
    select(next)
    if (location.hash.slice(1) !== next) history.pushState(null, '', '#' + next)
  }
  const biz = org
    ? (me?.businesses.find((b) => b.id === org)?.id ?? '')
    : (me?.businesses[0]?.id ?? '')
  function switchCompany(id: string, section: string) {
    history.pushState(null, '', '?company=' + encodeURIComponent(id) + '#' + section)
    O(id)
    select(section)
    E(undefined)
  }
  useEffect(() => {
    if (!org && biz)
      history.replaceState(null, '', '?company=' + encodeURIComponent(biz) + location.hash)
  }, [biz, org])
  const { data, error: err, pending, date, pick: D } = useCalendar(biz)
  const flags = data?.business.policy.flags
  const items = tabs.filter(([id]) =>
    id === 'locations'
      ? flags?.locations
      : id === 'promotions'
        ? flags?.discounts
        : id === 'report'
          ? flags?.analytics
          : id === 'events'
            ? flags?.hooks
            : true,
  )

  const tab = items.some(([id]) => id === selectedTab) ? selectedTab : 'day'
  useEffect(() => {
    if (flags && tab !== selectedTab) {
      select(tab)
      history.replaceState(null, '', '#' + tab)
    }
  }, [flags, selectedTab, tab])

  const {
    data: details,
    isLoading: loadingDetails,
    error: detailsError,
  } = useApi<Details>(
    'details',
    { biz },
    !!biz &&
      (['settings', 'report', 'events', 'promotions'].includes(tab) ||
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
  if (org && !biz)
    return (
      <section className={panelClass}>
        <p role="alert">Компания недоступна для этого аккаунта.</p>
        <a className="underline" href="/">
          Вернуться в кабинет
        </a>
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
        showCreate(false)
        switchCompany(r.id, 'rooms')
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
      <div className="flex items-center justify-between gap-2 mb-2 max-lg:border-b max-lg:border-zinc-200 max-lg:pb-2">
        <div className="flex min-w-0 items-center gap-1">
          <SectionMenu items={items} value={tab} />
          <Menu key={biz} title={data?.business.name ?? 'Компания'}>
            <p className="px-3 pt-1 text-xs text-zinc-600">Мои компании</p>
            {me.businesses.map((b) => (
              <MenuItem
                key={b.id}
                aria-current={biz === b.id}
                className="justify-start! text-left wrap-anywhere aria-current:bg-zinc-100"
                onClick={() => {
                  switchCompany(b.id, 'day')
                }}
              >
                {b.name}
              </MenuItem>
            ))}
            <MenuItem className="justify-start! text-[#ad0062]" onClick={() => showCreate(true)}>
              Новая компания
            </MenuItem>
          </Menu>
          {creating && (
            <Modal title="Новая компания" close={() => showCreate(false)}>
              <p>
                У компании будут свои залы и брони. Ещё один адрес добавьте в разделе «Филиалы».
              </p>
              {create}
            </Modal>
          )}
        </div>
        <a
          className="shrink-0 text-[#ad0062] font-medium max-[380px]:text-xs"
          href={link}
          target="_blank"
          rel="noreferrer"
        >
          Страница клиента ↗
        </a>
      </div>
      <Navigation compact items={items} value={tab} select={T}>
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
                <div key={h.id} className={rowClass}>
                  <button
                    className="flex flex-1 min-w-0 items-center flex-wrap justify-between gap-3 hover:bg-stone-50 text-left min-h-11"
                    onClick={() => E(h)}
                  >
                    <strong>{h.name}</strong>
                    {flags?.locations && (
                      <span>{data.sites.find((s) => s.id === h.site)?.name}</span>
                    )}
                    <span>
                      {clock(h.config.open)}–{clock(h.config.close)}
                    </span>
                    <b>
                      {h.config.base} {unit(data.business.currency)}/ч ›
                    </b>
                  </button>
                  <Action
                    secondary
                    confirmation={
                      'Отправить в архив «' +
                      h.name +
                      '»? История сохранится, новые брони станут недоступны.'
                    }
                    run={() => save('archiveHall', { biz, id: h.id, archived: true })}
                  >
                    В архив
                  </Action>
                </div>
              ))}
              {!data.halls.length && 'Настройте часы работы и тариф для первого зала.'}
            </section>
            {data.archivedHalls.length > 0 && (
              <Disclosure title={'Архив залов · ' + data.archivedHalls.length}>
                {data.archivedHalls.map((h) => (
                  <div key={h.id} className={rowClass}>
                    <strong>
                      {h.name} · {data.sites.find((s) => s.id === h.site)?.name}
                    </strong>
                    <Action
                      secondary
                      run={() => save('archiveHall', { biz, id: h.id, archived: false })}
                    >
                      Восстановить
                    </Action>
                  </div>
                ))}
              </Disclosure>
            )}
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
        {data && tab === 'locations' && <Directory key={biz} data={data} />}
        {data && details && tab === 'promotions' && (
          <Directory key={biz} data={data} promos={details.promos} />
        )}
        {data && details && flags?.analytics && tab === 'report' && (
          <Report key={biz} biz={biz} data={data} details={details} />
        )}
        {data && details && tab === 'settings' && (
          <PolicyEditor
            key={biz + JSON.stringify(details.settings)}
            biz={biz}
            settings={details.settings}
          />
        )}
        {flags?.hooks && details && tab === 'events' && (
          <Subscriptions key={biz} biz={biz} details={details} />
        )}
      </Navigation>
    </>
  )
}
type Props = { biz: string; data: Calendar; details: Details }
function Refunds({ data, details }: Pick<Props, 'data' | 'details'>) {
  const { id: biz, policy, zone, currency } = data.business
  if (!policy.flags.payments || !details.refunds.length) return null
  return (
    <section className="my-4">
      <h2 className="text-lg font-semibold">Возвраты за отменённые брони</h2>
      {details.refunds.map((b) => {
        const start = localTime(zone, new Date(b.starts))
        const label = [
          [...data.halls, ...data.archivedHalls].find((h) => h.id === b.hall)?.name,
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
              run={() => save('refund', { biz, id: b.id })}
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
  const halls = [...data.halls, ...data.archivedHalls]
  if (
    site !== 'all' &&
    (!data.business.policy.flags.locations || !data.sites.some((s) => s.id === site))
  ) {
    S('all')
    H('all')
  }
  if (hall !== 'all' && !halls.some((h) => h.id === hall && (site === 'all' || site === h.site)))
    H('all')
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
              ...halls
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
