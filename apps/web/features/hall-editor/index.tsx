import type { Business } from '../../entities/booking'
import { useState } from 'react'
import { Action, Button, Choice, Field, Modal } from '../../shared/ui'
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
    policy: { interval, flags },
  } = business
  const [name, N] = useState(hall?.name ?? ''),
    [site, S] = useState(hall?.site ?? sites[0].id),
    [c, C] = useState<Config>(
      hall?.config ?? { days: week, open: 480, close: 1320, base: 1000, rules: [] },
    )
  return (
    <Modal title={hall ? 'Настройки зала' : 'Новый зал'} close={close}>
      <Field label="Название" value={name} onChange={(e) => N(e.target.value)} />
      {flags.locations && (
        <Choice
          label="Филиал"
          value={site}
          options={sites.map((s) => [s.id, s.name])}
          onChange={S}
        />
      )}
      <Week value={c.days} set={(days) => C({ ...c, days })} />
      <div className="flex gap-2">
        {(['open', 'close'] as const).map((k) => (
          <Choice
            key={k}
            label={k === 'open' ? 'Открытие' : 'Закрытие'}
            value={String(c[k])}
            options={times(0, 1440, interval)}
            onChange={(s) => C({ ...c, [k]: +s })}
          />
        ))}
      </div>
      <Field
        label={'Базовый тариф, ' + unit(currency) + '/час'}
        type="number"
        value={c.base}
        onChange={(e) => C({ ...c, base: +e.target.value })}
      />
      {c.rules.map((r, i) => {
        const patch = (part: Partial<typeof r>) =>
          C({ ...c, rules: c.rules.map((x, j) => (j === i ? { ...x, ...part } : x)) })
        return (
          <div className="grid gap-2 border-t border-stone-200 pt-3" key={i}>
            <Week value={r.days} set={(days) => patch({ days })} />
            <div className="flex gap-2">
              {(['from', 'to'] as const).map((k) => (
                <Choice
                  key={k}
                  label={k === 'from' ? 'С' : 'До'}
                  value={String(r[k])}
                  options={times(0, 1440, interval)}
                  onChange={(s) => patch({ [k]: +s })}
                />
              ))}
            </div>
            <div className="flex gap-2">
              <Field
                type="number"
                step={interval}
                label="От скольких минут"
                value={r.min}
                onChange={(e) => patch({ min: +e.target.value })}
              />
              <Field
                type="number"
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
          C({ ...c, rules: [...c.rules, { days: week, from: 1080, to: 1320, min: 0, rate: 1500 }] })
        }
      >
        + Добавить тариф
      </Button>
      <Action
        run={async () => {
          await save('admin', { biz, action: 'hall', site, name, config: c, id: hall?.id })
          close()
        }}
      >
        Сохранить
      </Action>
    </Modal>
  )
}
