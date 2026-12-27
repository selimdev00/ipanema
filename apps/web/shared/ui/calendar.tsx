import * as Popover from '@radix-ui/react-popover'
import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react'
import { useId, useState, useRef, useLayoutEffect, type KeyboardEvent } from 'react'

export const control =
  'h-11 min-w-0 max-w-full rounded-lg border border-stone-300 bg-white px-3 text-base hover:border-[#75988b] focus-visible:border-[#125445] motion-safe:transition-colors'
const short = new Intl.DateTimeFormat('ru-RU', {
  timeZone: 'UTC',
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
})
const full = new Intl.DateTimeFormat('ru-RU', { timeZone: 'UTC', dateStyle: 'full' })
const month = new Intl.DateTimeFormat('ru-RU', { timeZone: 'UTC', month: 'long', year: 'numeric' })
export const formatDay = (iso: string) => short.format(new Date(iso))
const isoDay = (date: Date) => date.toISOString().slice(0, 10)
const weekday = (date: Date) => (date.getUTCDay() + 6) % 7
function move(value: string, days: number, months = 0) {
  const d = new Date(value)
  if (months) {
    const original = d.getUTCDate()
    d.setUTCMonth(d.getUTCMonth() + months + 1, 0)
    d.setUTCDate(Math.min(original, d.getUTCDate()))
  }
  d.setUTCDate(d.getUTCDate() + days)
  return d.getUTCFullYear() > 0 && d.getUTCFullYear() < 10000 ? isoDay(d) : value
}
const arrow =
  'grid size-10 place-items-center rounded-lg hover:bg-[#e8eee8] motion-safe:transition active:bg-[#d2e6d9]'
export function DatePicker({
  label,
  value,
  today,
  onChange,
  compact = false,
}: {
  label: string
  value: string
  today: string
  onChange: (day: string) => void
  compact?: boolean
}) {
  const id = useId()
  const [open, setOpen] = useState(false)
  const [cursor, setCursor] = useState(value)
  const active = useRef<HTMLButtonElement>(null)
  const focusDay = useRef(false)
  useLayoutEffect(() => {
    if (focusDay.current) {
      active.current?.focus()
      focusDay.current = false
    }
  }, [cursor])
  const first = cursor.slice(0, 8) + '01'
  const offset = weekday(new Date(first))
  const heading = month.format(new Date(cursor))
  function navigate(e: KeyboardEvent) {
    const day = weekday(new Date(cursor))
    const delta: Record<string, number> = {
      ArrowLeft: -1,
      ArrowRight: 1,
      ArrowUp: -7,
      ArrowDown: 7,
      Home: -day,
      End: 6 - day,
    }
    const page = e.key === 'PageUp' ? -1 : e.key === 'PageDown' ? 1 : 0
    if (!page && !(e.key in delta)) return
    e.preventDefault()
    const next = move(cursor, delta[e.key] ?? 0, page * (e.shiftKey ? 12 : 1))
    focusDay.current = next !== cursor
    setCursor(next)
  }
  function choose(day: string) {
    setOpen(false)
    onChange(day)
  }
  return (
    <div className="grid min-w-0 gap-1">
      <Popover.Root
        modal
        open={open}
        onOpenChange={(v) => {
          if (v) setCursor(value)
          setOpen(v)
        }}
      >
        {!compact && <label htmlFor={id}>{label}</label>}
        <Popover.Trigger
          id={id}
          aria-label={label + ' · ' + formatDay(value)}
          className={
            control +
            ' flex items-center justify-between gap-2 whitespace-nowrap data-[state=open]:border-[#125445] max-sm:px-2'
          }
        >
          {formatDay(value)}
          <CalendarDays size={17} aria-hidden className="shrink-0 text-[#45675d]" />
        </Popover.Trigger>
        <Popover.Portal>
          <Popover.Content
            aria-label={'Календарь · ' + label}
            align="start"
            sideOffset={6}
            collisionPadding={8}
            onOpenAutoFocus={(e) => {
              e.preventDefault()
              active.current?.focus()
            }}
            className="z-60 w-[min(332px,calc(100vw-16px))] max-h-[var(--radix-popover-content-available-height)] overflow-auto overscroll-contain rounded-2xl border border-stone-200 bg-white p-3 shadow-xl origin-(--radix-popover-content-transform-origin) motion-safe:transition-[scale,opacity] motion-safe:duration-200 starting:scale-95 starting:opacity-0"
          >
            <div className="flex items-center justify-between">
              <button
                type="button"
                className={arrow}
                aria-label="Предыдущий месяц"
                onClick={() => setCursor(move(cursor, 0, -1))}
              >
                <ChevronLeft size={18} />
              </button>
              <strong aria-live="polite" className="text-base first-letter:uppercase">
                {heading}
              </strong>
              <button
                type="button"
                className={arrow}
                aria-label="Следующий месяц"
                onClick={() => setCursor(move(cursor, 0, 1))}
              >
                <ChevronRight size={18} />
              </button>
            </div>
            <div aria-hidden className="grid grid-cols-7 text-center text-xs text-stone-600 py-2">
              {['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'].map((d) => (
                <span key={d}>{d}</span>
              ))}
            </div>
            <div
              key={first}
              role="group"
              aria-label={heading}
              onKeyDown={navigate}
              className="grid grid-cols-7 motion-safe:transition-opacity starting:opacity-0"
            >
              {Array.from({ length: 42 }, (_, i) => {
                const day = move(first, i - offset)
                const selected = day === value
                return (
                  <button
                    key={i}
                    type="button"
                    ref={day === cursor ? active : null}
                    tabIndex={day === cursor ? 0 : -1}
                    aria-pressed={selected}
                    aria-current={day === today ? 'date' : undefined}
                    aria-label={full.format(new Date(day))}
                    className={
                      'h-10 rounded-lg motion-safe:transition motion-safe:active:scale-90 ' +
                      (selected
                        ? 'bg-[#125445] font-semibold text-white'
                        : 'hover:bg-[#e8eee8] ' +
                          (day.slice(0, 7) === cursor.slice(0, 7) ? '' : 'text-stone-500 ')) +
                      (day === today && !selected
                        ? ' ring-1 ring-inset ring-[#125445] font-semibold'
                        : '')
                    }
                    onClick={() => choose(day)}
                  >
                    {Number(day.slice(-2))}
                  </button>
                )
              })}
            </div>
            <div className="mt-2 flex justify-between border-t border-stone-200 pt-1 font-medium">
              <button
                type="button"
                className="px-3 h-10 rounded-lg hover:bg-[#e8eee8]"
                onClick={() => choose(today)}
              >
                Сегодня
              </button>
              <Popover.Close className="px-3 h-10 rounded-lg hover:bg-[#e8eee8]">
                Закрыть
              </Popover.Close>
            </div>
          </Popover.Content>
        </Popover.Portal>
      </Popover.Root>
    </div>
  )
}
