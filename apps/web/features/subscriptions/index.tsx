import {
  Disclosure,
  rowClass,
  panelClass,
  Action,
  Button,
  Choice,
  Field,
  Modal,
  SaveForm,
  Toggle,
} from '../../shared/ui'
import { useState } from 'react'
import { save, useApi } from '../../shared/api'
type Subscription = {
  archived: boolean
  id: string
  name: string
  target: string
  enabled: boolean
  types: string[]
  secret: string
  timeout: number
  attempts: number
  backoff: number
}
export type Hooks = {
  moreEvents: boolean
  settings: { enabled: boolean; secret: string; zone: string }
  targets: string[]
  subscriptions: Subscription[]
  events: {
    id: string
    body: { id: string; type: string }
    subscription: string
    delivered: string | null
    error: string | null
    exhausted: boolean
    next_try: string
    history: { at: string; error: string | null }[]
  }[]
}
function deliveryStatus(event: Hooks['events'][number], zone: string) {
  if (event.delivered) return 'Доставлено'
  if (event.exhausted && event.error === 'Отключено') return 'Доставка отключена'
  const error = event.error?.replace(/^Error: /, '')
  if (event.exhausted) return error ? 'Попытки исчерпаны · ' + error : 'Попытки исчерпаны'
  if (!error) return 'В очереди'
  const next = new Date(event.next_try).toLocaleString('ru-RU', { timeZone: zone })
  return 'Автоповтор запланирован на ' + next + ' · ' + error
}

const types = ['booking.created', 'booking.updated', 'booking.cancelled']
function Editor({
  biz,
  initial,
  targets,
  close,
}: {
  biz: string
  initial?: Subscription
  targets: string[]
  close: () => void
}) {
  const [target, T] = useState(initial?.target ?? targets[0])
  return (
    <Modal
      changed={target !== (initial?.target ?? targets[0])}
      title={initial ? 'Настройки подписки' : 'Новая подписка'}
      close={close}
    >
      <SaveForm
        title="Сохранить подписку"
        submit={async (form) => {
          if (!form.has('types')) throw Error('Выберите хотя бы одно событие')
          await save(initial ? 'editSubscription' : 'subscription', {
            biz,
            id: initial?.id,
            name: form.get('name'),
            target,
            enabled: form.has('enabled'),
            types: form.getAll('types'),
            timeout: Number(form.get('timeout')),
            attempts: Number(form.get('attempts')),
            backoff: Number(form.get('backoff')),
          })
          close()
        }}
      >
        <Field
          label="Название подписки"
          name="name"
          required
          maxLength={64}
          defaultValue={initial?.name}
        />
        <label className="min-w-0">
          Получатель
          <Choice
            label="Получатель"
            value={target}
            options={targets.map((v) => [v, v])}
            onChange={T}
          />
        </label>
        <fieldset>
          <legend className="font-semibold">События бронирования</legend>
          {types.map((t) => (
            <Toggle
              key={t}
              name="types"
              value={t}
              checked={initial?.types.includes(t) ?? true}
              label={t}
            />
          ))}
        </fieldset>
        <Field
          label="Таймаут, мс"
          name="timeout"
          type="number"
          required
          min={100}
          max={5000}
          defaultValue={initial?.timeout ?? 2000}
        />
        <div className="grid grid-cols-2 items-end gap-3">
          <Field
            label="Число попыток"
            type="number"
            required
            min={1}
            max={8}
            name="attempts"
            defaultValue={initial?.attempts ?? 5}
          />
          <Field
            label="Задержка, с"
            type="number"
            required
            min={1}
            max={60}
            name="backoff"
            defaultValue={initial?.backoff ?? 5}
          />
        </div>
        <Toggle name="enabled" label="Подписка активна" checked={initial?.enabled ?? true} />
      </SaveForm>
    </Modal>
  )
}
export function Subscriptions({ biz, details }: { biz: string; details: Hooks }) {
  const { settings, targets, subscriptions } = details
  const [offset, page] = useState(0),
    [failed, filter] = useState(false)
  const custom = offset !== 0 || failed
  const history = useApi<Hooks>('details', { biz, offset, failed }, custom)
  const result = custom ? history.data : details
  const events = result?.events ?? []
  const active = subscriptions.filter((s) => !s.archived)
  const archived = subscriptions.filter((s) => s.archived)
  const [edit, E] = useState<Subscription | null>()
  return (
    <div className="grid gap-5">
      <section className={panelClass}>
        <div className="flex flex-wrap justify-between items-start gap-3">
          <div>
            <h2 className="mb-3 text-lg font-semibold">Вебхуки</h2>
            <p>{settings.enabled ? 'Доставка включена' : 'Доставка отключена для всех подписок'}</p>
          </div>
          <Action
            secondary
            confirmation={settings.enabled ? 'Отключить доставку для всех подписок?' : undefined}
            run={() => save('hooks', { biz, enabled: !settings.enabled })}
          >
            {settings.enabled ? 'Отключить интеграцию' : 'Включить интеграцию'}
          </Action>
        </div>
        <Disclosure title="Учебная CRM · входящие события">
          <code className="block break-all">POST /api/v2/businesses/{biz}/webhook-events</code>
          <code className="break-all">Bearer {settings.secret}</code>
        </Disclosure>
      </section>
      <section className={panelClass}>
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="mb-3 text-lg font-semibold">Подписки</h2>
          {targets.length ? (
            <Button variant="primary" onClick={() => E(null)}>
              Добавить подписку
            </Button>
          ) : (
            <p>Нет доступных получателей</p>
          )}
        </div>
        {!active.length && <p>Подписок пока нет.</p>}
        {active.map((s) => (
          <div key={s.id} className={rowClass}>
            <div className="min-w-0 wrap-anywhere">
              <strong>{s.name}</strong> · {s.target} · {s.enabled ? 'Активна' : 'Отключена'}
              <p>{s.types.join(', ')}</p>
              <Disclosure title={<>Секрет подписки</>}>
                <code>{s.secret}</code>
              </Disclosure>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button variant="soft" onClick={() => E(s)}>
                Изменить
              </Button>
              <Action
                secondary
                confirmation={
                  'Отправить в архив «' + s.name + '»? Доставка остановится. История сохранится.'
                }
                run={() => save('archiveSubscription', { biz, id: s.id, archived: true })}
              >
                В архив
              </Action>
            </div>
          </div>
        ))}
        {archived.length > 0 && (
          <Disclosure title={'Архив подписок · ' + archived.length}>
            <p>После восстановления включите доставку в настройках подписки.</p>
            {archived.map((s) => (
              <div key={s.id} className={rowClass}>
                <strong>
                  {s.name} · {s.target}
                </strong>
                <Action
                  secondary
                  run={() => save('archiveSubscription', { biz, id: s.id, archived: false })}
                >
                  Восстановить
                </Action>
              </div>
            ))}
          </Disclosure>
        )}
        {edit !== undefined && (
          <Editor
            biz={biz}
            targets={targets}
            initial={edit ?? undefined}
            close={() => E(undefined)}
          />
        )}
      </section>
      <section className={panelClass}>
        <h2 className="mb-3 text-lg font-semibold">История доставки</h2>
        <label className="inline-flex items-center gap-2 min-h-11">
          <input
            className="size-5 accent-[#b60068]"
            type="checkbox"
            checked={failed}
            onChange={(e) => {
              filter(e.target.checked)
              page(0)
            }}
          />
          Только неудачные доставки
        </label>
        {custom && history.error && <p role="alert">{history.error.message}</p>}
        {custom && history.isLoading && <p role="status">Загружаем историю…</p>}
        {events.length > 0 && <p className="text-stone-600">Часовой пояс · {settings.zone}</p>}
        {result && !events.length && (
          <p>
            {offset
              ? 'На этой странице больше нет событий.'
              : failed
                ? 'Нет неудачных доставок.'
                : 'Создайте бронь, чтобы увидеть исходящее событие.'}
          </p>
        )}
        {events.map((e) => (
          <div key={e.id} className={rowClass}>
            <div className="min-w-0 wrap-anywhere">
              <strong>{e.body.type}</strong> · {e.body.id.slice(0, 8)} ·{' '}
              {subscriptions.find((s) => s.id === e.subscription)?.name ?? e.subscription}
              <p role="status">{deliveryStatus(e, settings.zone)}</p>
              <Disclosure title={<>Попытки ({e.history.length})</>}>
                {!e.history.length && <p>Попыток пока нет</p>}
                {e.history.map((h, i) => (
                  <p key={i}>
                    {new Date(h.at).toLocaleString('ru-RU', { timeZone: settings.zone })} ·{' '}
                    {h.error || 'Доставлено'}
                  </p>
                ))}
              </Disclosure>
            </div>
            {!e.delivered && e.exhausted && (
              <Action
                secondary
                disabled={
                  !settings.enabled ||
                  !subscriptions.some((s) => s.id === e.subscription && s.enabled && !s.archived)
                }
                run={() => save('retry', { biz, id: e.id })}
              >
                Повторить
              </Action>
            )}
          </div>
        ))}
        {(offset > 0 || result?.moreEvents) && (
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <Button variant="soft" disabled={!offset} onClick={() => page(offset - 30)}>
              Назад
            </Button>
            <span role="status">Страница {1 + offset / 30}</span>
            <Button variant="soft" disabled={!result?.moreEvents} onClick={() => page(offset + 30)}>
              Далее
            </Button>
          </div>
        )}
      </section>
    </div>
  )
}
