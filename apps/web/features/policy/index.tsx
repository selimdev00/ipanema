import { panelClass, Choice, Field, SaveForm, Toggle } from '../../shared/ui'
import { useState } from 'react'
import { save } from '../../shared/api'
import type { Policy } from '../../entities/booking'
export type SettingsData = {
  zone: string
  currency: string
  policy: Policy & { limits: Record<string, number> }
}
const labels: Record<keyof Policy['flags'], string> = {
  series: 'Серии броней',
  discounts: 'Скидки и промокоды',
  analytics: 'Аналитика',
  payments: 'Оплата и возвраты',
  locations: 'Филиалы',
  hooks: 'Вебхуки',
}
const zones = ['Europe/Moscow', 'Asia/Ashgabat', 'UTC', 'Asia/Dubai', 'Asia/Tashkent']
export function PolicyEditor({ biz, settings }: { biz: string; settings: SettingsData }) {
  const { policy } = settings
  const operations = [
    ...new Set([
      'calendar',
      'preview',
      'book',
      'change',
      'details',
      'admin',
      'policy',
      'report',
      'subscription',
      'incoming',
      ...Object.keys(policy.limits),
    ]),
  ]
  const [zone, Z] = useState(settings.zone),
    [currency, C] = useState(settings.currency),
    [interval, I] = useState(String(policy.interval))
  return (
    <section className={panelClass + ' md:col-span-2'}>
      <h2 className="mb-3 text-lg font-semibold">Правила бронирования</h2>
      <SaveForm
        title="Сохранить настройки"
        submit={async (form) => {
          const number = (key: string) => Number(form.get(key))
          await save('policy', {
            biz,
            zone,
            currency,
            policy: {
              interval: +interval,
              repeatWeeks: number('repeatWeeks'),
              maxCount: number('maxCount'),
              cancelHours: number('cancelHours'),
              flags: Object.fromEntries(Object.keys(labels).map((key) => [key, form.has(key)])),
              limits: Object.fromEntries(
                operations
                  .filter((k) => form.get('limit.' + k))
                  .map((key) => [key, number('limit.' + key)]),
              ),
            },
          })
        }}
      >
        <div className="grid gap-3 md:grid-cols-3 items-end">
          <label className="min-w-0">
            Часовой пояс
            <Choice
              label="Часовой пояс"
              value={zone}
              options={zones.map((v) => [v, v])}
              onChange={Z}
            />
          </label>
          <label className="min-w-0">
            Валюта
            <Choice
              label="Валюта"
              value={currency}
              options={['RUB', 'USD', 'EUR', 'TMT'].map((v) => [v, v])}
              onChange={C}
            />
          </label>
          <label className="min-w-0">
            Шаг расписания
            <Choice
              label="Шаг расписания"
              value={interval}
              options={[
                ['30', '30 минут'],
                ['60', '60 минут'],
              ]}
              onChange={I}
            />
          </label>
          <p className="md:col-span-3 text-stone-600">
            После первой брони часовой пояс и валюту изменить нельзя.
          </p>
          <Field
            label="Интервал повторов, недель"
            name="repeatWeeks"
            type="number"
            required
            min={1}
            max={4}
            defaultValue={policy.repeatWeeks}
          />
          <Field
            label="Максимум броней в серии"
            name="maxCount"
            type="number"
            required
            min={1}
            max={52}
            defaultValue={policy.maxCount}
          />
          <Field
            label="Срок отмены до начала, ч"
            name="cancelHours"
            type="number"
            required
            min={0}
            max={168}
            defaultValue={policy.cancelHours}
          />
        </div>
        <fieldset>
          <legend className="font-semibold mb-1">Доступные функции</legend>
          <div className="grid sm:grid-cols-2 md:grid-cols-3 gap-x-3">
            {(Object.keys(labels) as (keyof Policy['flags'])[]).map((k) => (
              <Toggle key={k} name={k} checked={policy.flags[k]} label={labels[k]} />
            ))}
          </div>
        </fieldset>
        <details>
          <summary className="cursor-pointer font-semibold">Лимиты запросов по операциям</summary>
          <p className="mt-2">
            Запросов в минуту на пользователя. Оставьте поле пустым для стандартного лимита 600.
          </p>
          <div className="grid gap-3 grid-cols-2 md:grid-cols-4 mt-3">
            {operations.map((k) => (
              <Field
                key={k}
                label={k}
                type="number"
                placeholder="600"
                min={1}
                max={10000}
                defaultValue={policy.limits[k]}
                name={'limit.' + k}
              />
            ))}
          </div>
        </details>
      </SaveForm>
    </section>
  )
}
