import { control } from './calendar'
export { DatePicker, formatDay } from './calendar'
import * as Dialog from '@radix-ui/react-dialog'
import * as Select from '@radix-ui/react-select'
import * as Tabs from '@radix-ui/react-tabs'
import * as Popover from '@radix-ui/react-popover'
import { ChevronDown, Check, X, Menu as MenuIcon } from 'lucide-react'
import { useEffect, useId, useState, type ReactNode, type ComponentProps } from 'react'
export const panelClass = 'min-w-0 border-y border-zinc-200 bg-white p-4 sm:p-5 sm:border-x'
export const rowClass =
  'flex flex-wrap items-center justify-between gap-3 border-b border-[#ededee] py-3.5 max-[601px]:text-[13px]'
export const toolbarClass =
  'mb-[18px] flex flex-wrap items-center gap-3 max-[601px]:gap-[7px] max-[601px]:[&>div:first-child_button]:px-[7px] max-[601px]:[&>div:first-child]:flex-wrap'
const popup =
  'z-50 max-w-[calc(100vw-16px)] wrap-anywhere motion-safe:transition-[scale,opacity] starting:scale-95 starting:opacity-0 max-h-[min(340px,var(--radix-select-content-available-height,340px))] min-w-[var(--radix-select-trigger-width)] overflow-auto rounded-xl border border-stone-200 bg-white p-2 shadow-lg'
const variants = {
  plain: 'hover:bg-[#f2f2f4]',
  primary: 'bg-[#b60068] text-white hover:bg-[#930054]',
  soft: 'bg-[#f2f2f4] hover:bg-[#ffe0f0]',
}
export function Button({
  className = '',
  variant = 'plain',
  ...props
}: ComponentProps<'button'> & { variant?: keyof typeof variants }) {
  return (
    <button
      type="button"
      className={
        'inline-flex items-center justify-center gap-2 rounded-md min-h-11 px-3 py-2 text-sm font-medium motion-safe:transition motion-safe:active:enabled:scale-[.97] disabled:cursor-not-allowed disabled:opacity-55 ' +
        variants[variant] +
        ' ' +
        className
      }
      {...props}
    />
  )
}
export function Field({ label, ...props }: ComponentProps<'input'> & { label: string }) {
  return (
    <label className="min-w-0 grid gap-1 text-sm">
      {label}
      <input name={label} autoComplete="off" className={control + ' w-full'} {...props} />
    </label>
  )
}
export function Choice({
  label,
  value,
  options,
  onChange,
}: {
  label: string
  value: string
  options: [string, string][]
  onChange: (s: string) => void
}) {
  return (
    <Select.Root value={value} onValueChange={onChange}>
      <Select.Trigger
        aria-label={label}
        className={
          control +
          ' flex items-center justify-between gap-2 max-lg:px-2 [label_&]:w-full [&>span]:truncate [&>svg]:shrink-0'
        }
      >
        <Select.Value placeholder={label} />
        <ChevronDown size={15} />
      </Select.Trigger>
      <Select.Portal>
        <Select.Content className={popup} collisionPadding={8} position="popper" sideOffset={4}>
          <Select.Viewport>
            {options.map(([id, text]) => (
              <Select.Item
                key={id}
                value={id}
                className="flex items-center justify-between gap-3 p-2 min-h-11 rounded-md data-highlighted:bg-[#fce5f2] data-highlighted:outline-none"
              >
                <Select.ItemText>{text}</Select.ItemText>
                <Select.ItemIndicator>
                  <Check size={14} />
                </Select.ItemIndicator>
              </Select.Item>
            ))}
          </Select.Viewport>
        </Select.Content>
      </Select.Portal>
    </Select.Root>
  )
}
export function Modal({
  changed = false,
  saved = false,
  title,
  close,
  children,
}: {
  saved?: boolean
  changed?: boolean
  title: string
  close: () => void
  children: ReactNode
}) {
  const [typed, mark] = useState(false)
  const dirty = !saved && (typed || changed)
  useEffect(() => {
    if (!dirty) return
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault()
      event.returnValue = true
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])
  const [opener] = useState(() => document.activeElement)
  return (
    <Dialog.Root
      open
      onOpenChange={(next) => {
        if (!next && (!dirty || window.confirm('Закрыть без сохранения изменений?'))) close()
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-30 bg-black/35 motion-safe:transition-opacity starting:opacity-0" />
        <Dialog.Content
          onChangeCapture={() => mark(true)}
          onCloseAutoFocus={(e) => {
            if (opener instanceof HTMLElement && opener.isConnected) {
              e.preventDefault()
              opener.focus()
            }
          }}
          aria-describedby={undefined}
          className="fixed z-40 left-1/2 top-1/2 -translate-1/2 max-h-[92dvh] w-[min(94vw,480px)] overflow-auto overscroll-contain bg-white p-4 sm:p-6 motion-safe:transition-[scale,opacity] motion-safe:duration-200 starting:scale-95 starting:opacity-0 rounded-xl shadow-xl grid gap-4"
        >
          <div className="flex items-center justify-between">
            <Dialog.Title className="text-xl font-semibold">{title}</Dialog.Title>
            <Dialog.Close
              className="grid size-10 shrink-0 place-items-center rounded-md hover:bg-[#f2f2f4]"
              aria-label="Закрыть"
            >
              <X />
            </Dialog.Close>
          </div>
          {children}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
export function MenuItem(props: ComponentProps<typeof Button>) {
  return (
    <Popover.Close asChild>
      <Button {...props} />
    </Popover.Close>
  )
}
export function Menu({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Popover.Root>
      <Popover.Trigger className="flex min-h-11 max-w-full items-center gap-1 text-sm text-[#ad0062] hover:underline [&>svg]:shrink-0">
        <span className="truncate">{title}</span>
        <ChevronDown size={14} />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          collisionPadding={8}
          align="start"
          className={
            popup +
            ' grid w-72 gap-2 max-h-[var(--radix-popover-content-available-height)]! overscroll-contain'
          }
          sideOffset={10}
        >
          {children}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  )
}
export function SectionMenu({ items, value }: { items: [string, string][]; value: string }) {
  return (
    <Popover.Root>
      <Popover.Trigger
        aria-label="Разделы"
        className="flex size-11 shrink-0 items-center justify-center rounded-md hover:bg-zinc-100 lg:hidden"
      >
        <MenuIcon aria-hidden size={22} />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          align="start"
          collisionPadding={8}
          sideOffset={4}
          className={
            popup +
            ' w-64 max-h-[var(--radix-popover-content-available-height)]! overscroll-contain'
          }
        >
          <nav aria-label="Разделы">
            {items.map(([id, label]) => (
              <Popover.Close key={id} asChild>
                <a
                  href={'#' + id}
                  aria-current={id === value ? 'page' : undefined}
                  className="flex min-h-11 items-center justify-between rounded-md px-3 font-medium hover:bg-zinc-100 aria-[current=page]:bg-pink-50 aria-[current=page]:text-[#ad0062]"
                >
                  {label}
                  {id === value && <Check size={16} aria-hidden />}
                </a>
              </Popover.Close>
            ))}
          </nav>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  )
}
export function Navigation({
  compact = false,
  items,
  value,
  select,
  children,
}: {
  compact?: boolean
  items: [string, ReactNode][]
  value: string
  select: (v: string) => void
  children: ReactNode
}) {
  return (
    <Tabs.Root value={value} onValueChange={select}>
      <Tabs.List
        aria-label="Разделы"
        className={
          (compact ? 'hidden lg:flex ' : 'flex ') +
          'flex-wrap gap-x-3 sm:gap-x-6 border-b border-[#dedde0]'
        }
      >
        {items.map(([id, label]) => (
          <Tabs.Trigger
            className="whitespace-nowrap px-1.5 relative motion-safe:transition-colors after:absolute after:h-[3px] after:inset-x-0 after:-bottom-[3px] after:bg-[#ff0096] after:scale-x-0 data-[state=active]:after:scale-x-100 motion-safe:after:transition-transform motion-safe:after:duration-200 hover:text-[#ac0062] focus-visible:outline-offset-[-3px]! focus-visible:outline-2! border-b-3 border-transparent py-2.5 text-[#555960] data-[state=active]:text-[#ac0062] font-medium"
            value={id}
            key={id}
          >
            {label}
          </Tabs.Trigger>
        ))}
      </Tabs.List>
      <Tabs.Content
        value={value}
        key={value}
        className="motion-safe:transition-opacity motion-safe:duration-200 starting:opacity-0"
      >
        {children}
      </Tabs.Content>
    </Tabs.Root>
  )
}
function focusError(node: HTMLParagraphElement | null) {
  node?.focus()
}
export function Action({
  run,
  children,
  disabled = false,
  secondary = false,
  plain = false,
  confirmation,
}: {
  run: () => Promise<unknown>
  children: ReactNode
  disabled?: boolean
  secondary?: boolean
  plain?: boolean
  confirmation?: string
}) {
  const [error, set] = useState(''),
    [pending, wait] = useState(false)
  return (
    <>
      <Button
        disabled={pending || disabled}
        className={plain ? 'min-w-11 text-[#ad0062]' : ''}
        variant={plain ? 'plain' : secondary ? 'soft' : 'primary'}
        onClick={async () => {
          if (confirmation && !window.confirm(confirmation)) return
          set('')
          wait(true)
          try {
            await run()
          } catch (e) {
            set((e as Error).message)
          } finally {
            wait(false)
          }
        }}
      >
        {pending ? 'Сохраняем…' : children}
      </Button>
      {error && (
        <p role="alert" tabIndex={-1} ref={focusError}>
          {error}
        </p>
      )}
    </>
  )
}
export function SaveForm({
  children,
  submit,
  title,
}: {
  children: ReactNode
  submit: (data: FormData) => Promise<unknown>
  title: string
}) {
  const [pending, wait] = useState(false),
    [error, set] = useState('')
  return (
    <form
      className="grid gap-4 min-w-0"
      onSubmit={async (e) => {
        e.preventDefault()
        if (pending) return
        set('')
        wait(true)
        try {
          await submit(new FormData(e.currentTarget))
        } catch (err) {
          set((err as Error).message)
        } finally {
          wait(false)
        }
      }}
    >
      {children}
      {error && (
        <p role="alert" tabIndex={-1} ref={focusError}>
          {error}
        </p>
      )}
      <Button type="submit" variant="primary" className="sm:justify-self-start" disabled={pending}>
        {pending ? 'Сохраняем…' : title}
      </Button>
    </form>
  )
}
export function Toggle({
  name,
  checked,
  label,
  value,
}: {
  name: string
  checked: boolean
  label: string
  value?: string
}) {
  return (
    <label className="flex items-center gap-2 min-h-11 cursor-pointer">
      <input
        className="size-5 shrink-0 min-h-0 accent-[#b60068]"
        type="checkbox"
        name={name}
        defaultChecked={checked}
        value={value}
      />
      {label}
    </label>
  )
}

export function Disclosure({ title, children }: { title: ReactNode; children: ReactNode }) {
  const id = useId()
  const [open, setOpen] = useState(false)
  return (
    <div className="min-w-0">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen(!open)}
        className="group inline-flex min-h-11 items-center gap-2 rounded-md text-start font-medium text-[#b60068] hover:underline underline-offset-4"
      >
        <ChevronDown
          aria-hidden
          size={16}
          className="shrink-0 motion-safe:transition-transform group-aria-expanded:rotate-180"
        />
        {title}
      </button>
      <div
        id={id}
        inert={!open}
        onInvalidCapture={(e) => {
          const input = e.target as HTMLInputElement
          setOpen(true)
          requestAnimationFrame(() => input.focus())
        }}
        className={
          'grid motion-safe:transition-[grid-template-rows,opacity] motion-safe:duration-200 ' +
          (open ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0')
        }
      >
        <div className="min-h-0 overflow-hidden">
          <div className="p-1">{children}</div>
        </div>
      </div>
    </div>
  )
}
