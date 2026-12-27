import { useState, useRef } from 'react'
import { Plus, Pencil, Trash2 } from 'lucide-react'
import type { Calendar } from '../../entities/booking'
import { today, plus, unit, type Site } from '../../entities/hall'
import { Button, Modal, SaveForm, Field, Choice, DatePicker, formatDay } from '../../shared/ui'
import { save } from '../../shared/api'

export type Promo = {
  id: string
  code: string
  until: string
  discount: { kind: string; value: number }
}
type Row = Site | Promo
const label = (r: Row) => ('code' in r ? r.code : r.name)
type Dialog = { mode: 'new' } | { mode: 'edit' | 'delete'; row: Row }

export function Directory({ data, promos }: { data: Calendar; promos?: Promo[] }) {
  const [dialog, open] = useState<Dialog>()
  const [changed, mark] = useState(false)
  const [message, setMessage] = useState('')
  const add = useRef<HTMLButtonElement>(null)
  const { id: biz, zone, currency } = data.business
  const date = today(zone)
  const items = promos ?? data.sites
  const counts = new Map<string, number>()
  for (const h of [...data.halls, ...data.archivedHalls])
    counts.set(h.site, (counts.get(h.site) ?? 0) + 1)
  const create = promos ? 'Добавить промокод' : 'Добавить филиал'
  const row = dialog && dialog.mode !== 'new' ? dialog.row : undefined
  function finish(text: string) {
    open(undefined)
    mark(false)
    setMessage(text)
    if (dialog?.mode === 'delete') requestAnimationFrame(() => add.current?.focus())
  }
  return (
    <>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <p className="text-zinc-600">
          {promos
            ? 'Действуют сегодня: ' +
              items.filter((r) => 'until' in r && r.until >= date).length +
              ' из ' +
              items.length
            : 'Филиалов: ' + items.length + ' · Залов: ' + data.halls.length}
        </p>
        <Button ref={add} variant="primary" onClick={() => open({ mode: 'new' })}>
          <Plus size={17} aria-hidden />
          {create}
        </Button>
      </div>
      <p role="status" className="sr-only">
        {message}
      </p>
      {!items.length ? (
        <p className="border-y border-zinc-200 py-8 text-center">
          Промокодов пока нет. Добавьте первый, чтобы предложить клиентам скидку.
        </p>
      ) : (
        <ul className="divide-y divide-zinc-200 border-y border-zinc-200 bg-white">
          {items.map((item) => {
            const name = label(item)
            const count = counts.get(item.id) ?? 0
            const blocked = promos
              ? ''
              : count
                ? 'Удаление недоступно, пока есть залы, включая архивные.'
                : items.length === 1
                  ? 'Нельзя удалить единственный филиал.'
                  : ''
            return (
              <li
                key={item.id}
                className="grid items-center gap-x-5 gap-y-2 px-3 py-4 sm:px-5 md:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)_auto]"
              >
                <strong className="text-base">{name}</strong>
                {'code' in item ? (
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                    <span className="font-medium">
                      {item.discount.value}
                      {item.discount.kind === 'percent' ? '%' : ' ' + unit(currency)}
                    </span>
                    <span className={item.until < date ? 'text-zinc-600' : 'text-teal-800'}>
                      {item.until < date ? 'Истёк' : 'Действует до'} {formatDay(item.until)}
                    </span>
                  </div>
                ) : (
                  <div>
                    <span>{count ? 'Залов: ' + count : 'Нет залов'}</span>
                    {blocked && <p className="mt-1 text-xs text-zinc-600">{blocked}</p>}
                  </div>
                )}
                <div className="flex flex-wrap gap-1">
                  <Button
                    aria-label={'Изменить ' + name}
                    variant="soft"
                    onClick={() => open({ mode: 'edit', row: item })}
                  >
                    <Pencil aria-hidden size={15} />
                    Изменить
                  </Button>
                  <Button
                    aria-label={'Удалить ' + name}
                    className="text-red-800"
                    disabled={!!blocked}
                    onClick={() => open({ mode: 'delete', row: item })}
                  >
                    <Trash2 aria-hidden size={15} />
                    Удалить
                  </Button>
                </div>
              </li>
            )
          })}
        </ul>
      )}
      {dialog?.mode === 'delete' ? (
        <Modal
          title={promos ? 'Удалить промокод?' : 'Удалить филиал?'}
          close={() => open(undefined)}
        >
          <p>
            <strong>{label(dialog.row)}</strong>.{' '}
            {promos
              ? 'Код перестанет действовать. Стоимость оформленных броней сохранится.'
              : 'Филиал исчезнет из списка. Это действие нельзя отменить.'}
          </p>
          <div className="flex flex-wrap items-start gap-3">
            <Button variant="soft" onClick={() => open(undefined)}>
              Отмена
            </Button>
            <SaveForm
              title="Удалить"
              submit={async () => {
                await save(promos ? 'deletePromo' : 'deleteSite', { biz, id: dialog.row.id })
                finish('Удалено: ' + label(dialog.row))
              }}
            >
              {null}
            </SaveForm>
          </div>
        </Modal>
      ) : (
        dialog && (
          <Modal
            changed={changed}
            title={row ? (promos ? 'Изменить промокод' : 'Изменить филиал') : create}
            close={() => {
              mark(false)
              open(undefined)
            }}
          >
            {promos ? (
              <PromoForm
                biz={biz}
                date={date}
                currency={currency}
                promo={row && 'code' in row ? row : undefined}
                mark={() => mark(true)}
                finish={finish}
              />
            ) : (
              <SaveForm
                title={row ? 'Сохранить' : 'Добавить'}
                submit={async (form) => {
                  const name = String(form.get('name')).trim()
                  if (!name) throw Error('Введите название филиала')
                  await save(row ? 'editSite' : 'site', { biz, id: row?.id, name })
                  finish('Филиал сохранён: ' + name)
                }}
              >
                <Field
                  label="Название филиала"
                  name="name"
                  required
                  maxLength={80}
                  defaultValue={row ? label(row) : ''}
                />
              </SaveForm>
            )}
          </Modal>
        )
      )}
    </>
  )
}
function PromoForm({
  mark,
  biz,
  date,
  currency,
  promo,
  finish,
}: {
  biz: string
  date: string
  currency: string
  promo?: Promo
  mark: () => void
  finish: (text: string) => void
}) {
  const [kind, setKind] = useState(promo?.discount.kind ?? 'percent')
  const [until, setUntil] = useState(promo?.until ?? plus(date, 30))
  return (
    <SaveForm
      title={promo ? 'Сохранить' : 'Добавить'}
      submit={async (form) => {
        const code = String(form.get('code')).trim()
        if (!code) throw Error('Введите промокод')
        await save(promo ? 'editPromo' : 'promo', {
          biz,
          id: promo?.id,
          code,
          until,
          discount: { kind, value: Number(form.get('value')) },
        })
        finish('Промокод сохранён: ' + code)
      }}
    >
      <Field
        label="Код"
        name="code"
        required
        maxLength={40}
        spellCheck={false}
        defaultValue={promo?.code}
      />
      <div className="grid grid-cols-2 gap-3">
        <Field
          label="Скидка"
          name="value"
          type="number"
          inputMode="numeric"
          min={1}
          max={kind === 'percent' ? 100 : 100000}
          required
          defaultValue={promo?.discount.value ?? 10}
        />
        <label className="grid gap-1">
          Единицы
          <Choice
            label="Единицы"
            value={kind}
            onChange={(v) => {
              mark()
              setKind(v)
            }}
            options={[
              ['percent', '%'],
              ['fixed', unit(currency)],
            ]}
          />
        </label>
      </div>
      <DatePicker
        label="Действует до"
        value={until}
        today={date}
        onChange={(v) => {
          mark()
          setUntil(v)
        }}
      />
    </SaveForm>
  )
}
