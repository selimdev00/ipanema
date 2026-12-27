import type { Business } from '../../entities/booking'
import { useState } from 'react'
import { SaveForm, Button, Choice, Field, Modal } from '../../shared/ui'
import { save } from '../../shared/api'
import { unit, days, times, type Config, type Hall, type Site } from '../../entities/hall'
const week = [1, 2, 3, 4, 5, 6, 0]
function Week({ value, set }: { value: number[]; set: (v: number[]) => void }) {
  return (
    <div className="flex gap-1">
      {week.map((d) => (
        <Button
          className="flex-1 px-1!"
          variant={value.includes(d) ? 'primary' : 'soft'}
          aria-pressed={value.includes(d)}
          key={d}
          onClick={() => set(value.includes(d) ? value.filter((x) => x !== d) : [...value, d])}
        >
          {days[d]}
        </Button>
      ))}
    </div>
  )
}
export function HallEditor({
  business,
  hall,
  sites,
  biz,
  close,
}: {
  business: Business
  hall?: Hall
  sites: Site[]
  biz: string
  close: () => void
}) {
  const {
    currency,
    policy: { flags },
  } = business
  const initial = hall?.config ?? { days: week, open: 480, close: 1320, base: 1000, rules: [] }
  const [name, N] = useState(hall?.name ?? ''),
    [site, S] = useState(hall?.site ?? sites[0].id),
    [c, C] = useState<Config>(initial)
  return (
    <Modal
      changed={
        site !== (hall?.site ?? sites[0].id) || JSON.stringify(c) !== JSON.stringify(initial)
      }
      title={hall ? 'Настройки зала' : 'Новый зал'}
      close={close}
    >
      <SaveForm
        title="Сохранить"
        submit={async () => {
          if (!name.trim()) throw Error('Введите название зала')
          if (!c.days.length) throw Error('Выберите рабочие дни')
          if (c.open >= c.close) throw Error('Закрытие должно быть позже открытия')
          if (c.rules.some((r) => !r.days.length || r.from >= r.to))
            throw Error('Проверьте дни и время действия тарифа')
          await save(hall ? 'editHall' : 'hall', { biz, site, name, config: c, id: hall?.id })
          close()
        }}
      >
        <Field
          required
          maxLength={80}
          label="Название"
          value={name}
          onChange={(e) => N(e.target.value)}
        />
        {flags.locations && (
          <label className="grid gap-1">
            Филиал
            <Choice
              label="Филиал"
              value={site}
              options={sites.map((s) => [s.id, s.name])}
              onChange={S}
            />
          </label>
        )}
        <fieldset>
          <legend className="mb-1">Рабочие дни</legend>
          <Week value={c.days} set={(days) => C({ ...c, days })} />
        </fieldset>
        <div className="grid grid-cols-2 items-end gap-2">
          {(['open', 'close'] as const).map((k) => (
            <label className="grid gap-1" key={k}>
              {k === 'open' ? 'Открытие' : 'Закрытие'}
              <Choice
                label={k === 'open' ? 'Открытие' : 'Закрытие'}
                value={String(c[k])}
                options={times(0, 1440, 30)}
                onChange={(s) => C({ ...c, [k]: +s })}
              />
            </label>
          ))}
        </div>
        <Field
          label={'Базовый тариф, ' + unit(currency) + '/час'}
          type="number"
          min={1}
          required
          max={100000}
          value={c.base}
          onChange={(e) => C({ ...c, base: +e.target.value })}
        />
        {c.rules.map((r, i) => {
          const patch = (part: Partial<typeof r>) =>
            C({ ...c, rules: c.rules.map((x, j) => (j === i ? { ...x, ...part } : x)) })
          return (
            <div className="grid gap-2 border-t border-stone-200 pt-3" key={i}>
              <Week value={r.days} set={(days) => patch({ days })} />
              <div className="grid grid-cols-2 items-end gap-2">
                {(['from', 'to'] as const).map((k) => (
                  <label className="grid gap-1" key={k}>
                    {k === 'from' ? 'С' : 'До'}
                    <Choice
                      label={k === 'from' ? 'С' : 'До'}
                      value={String(r[k])}
                      options={times(0, 1440, 30)}
                      onChange={(s) => patch({ [k]: +s })}
                    />
                  </label>
                ))}
              </div>
              <div className="grid grid-cols-2 items-end gap-2">
                <Field
                  type="number"
                  min={0}
                  required
                  max={1440}
                  step={30}
                  label="От скольких минут"
                  value={r.min}
                  onChange={(e) => patch({ min: +e.target.value })}
                />
                <Field
                  type="number"
                  min={1}
                  required
                  max={100000}
                  label={unit(currency) + '/час'}
                  value={r.rate}
                  onChange={(e) => patch({ rate: +e.target.value })}
                />
              </div>
              <Button onClick={() => C({ ...c, rules: c.rules.filter((x) => x !== r) })}>
                Удалить тариф
              </Button>
            </div>
          )
        })}
        <Button
          variant="soft"
          onClick={() =>
            C({
              ...c,
              rules: [...c.rules, { days: week, from: 1080, to: 1320, min: 0, rate: 1500 }],
            })
          }
        >
          + Добавить тариф
        </Button>
      </SaveForm>
    </Modal>
  )
}
