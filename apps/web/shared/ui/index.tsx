import * as Dialog from '@radix-ui/react-dialog'
import * as Select from '@radix-ui/react-select'
import * as Tabs from '@radix-ui/react-tabs'
import * as Popover from '@radix-ui/react-popover'
import { ChevronDown, Check, X } from 'lucide-react'
import { useState, type ReactNode, type ComponentProps } from 'react'
export const panelClass = 'min-w-0 rounded-2xl border border-stone-200 bg-white p-5'
export const rowClass =
  'flex flex-wrap items-center justify-between gap-3 border-b border-[#edf0ea] py-3.5 max-[601px]:text-[13px]'
export const toolbarClass =
  'mb-[18px] flex flex-wrap items-center gap-3 max-[601px]:gap-[7px] max-[601px]:[&>div:first-child_button]:px-[7px] max-[601px]:[&_input[type=date]]:max-w-[155px]'
const control =
  'min-h-10 min-w-0 max-w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-base'
const popup =
  'z-50 max-h-[min(340px,var(--radix-select-content-available-height,340px))] min-w-[var(--radix-select-trigger-width)] overflow-auto rounded-xl border border-stone-200 bg-white p-2 shadow-lg'
const variants = {
  plain: '',
  primary: 'bg-[#125445] text-white hover:bg-[#073e32]',
  soft: 'bg-[#e8eee8] hover:bg-[#d2e6d9]',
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
        'inline-flex items-center justify-center gap-2 rounded-lg px-3 py-2 text-sm font-medium transition-colors disabled:opacity-45 ' +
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
      <input className={control + ' w-full'} {...props} />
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
        className={control + ' flex items-center justify-between gap-2 [label_&]:w-full'}
      >
        <Select.Value placeholder={label} />
        <ChevronDown size={15} />
      </Select.Trigger>
      <Select.Portal>
        <Select.Content className={popup} position="popper" sideOffset={4}>
          <Select.Viewport>
            {options.map(([id, text]) => (
              <Select.Item
                key={id}
                value={id}
                className="flex items-center justify-between gap-3 p-2 rounded-md data-highlighted:bg-[#e0eede] data-highlighted:outline-none"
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
  title,
  close,
  children,
}: {
  title: string
  close: () => void
  children: ReactNode
}) {
  return (
    <Dialog.Root open onOpenChange={close}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-30 bg-black/35" />
        <Dialog.Content
          aria-describedby={undefined}
          className="fixed z-40 left-1/2 top-1/2 -translate-1/2 max-h-[92dvh] w-[min(94vw,480px)] overflow-auto bg-white p-6 rounded-2xl shadow-xl grid gap-4"
        >
          <div className="flex items-center justify-between">
            <Dialog.Title className="text-xl font-semibold">{title}</Dialog.Title>
            <Dialog.Close aria-label="Закрыть">
              <X />
            </Dialog.Close>
          </div>
          {children}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
export function Menu({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Popover.Root>
      <Popover.Trigger className="flex items-center gap-1 text-sm">
        {title}
        <ChevronDown size={14} />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content className={popup + ' grid gap-2'} sideOffset={10}>
          {children}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  )
}
export function Navigation({
  items,
  value,
  select,
}: {
  items: [string, ReactNode][]
  value: string
  select: (v: string) => void
}) {
  return (
    <Tabs.Root value={value} onValueChange={select}>
      <Tabs.List className="flex overflow-x-auto gap-5 border-b border-[#d6ded7]">
        {items.map(([id, label]) => (
          <Tabs.Trigger
            className="whitespace-nowrap border-b-3 border-transparent py-2.5 text-[#526960] data-[state=active]:border-[#1d6b55] data-[state=active]:text-[#123e36] data-[state=active]:font-[650]"
            value={id}
            key={id}
          >
            {label}
          </Tabs.Trigger>
        ))}
      </Tabs.List>
    </Tabs.Root>
  )
}
export function Action({
  run,
  children,
  disabled = false,
  secondary = false,
}: {
  run: () => Promise<unknown>
  children: ReactNode
  disabled?: boolean
  secondary?: boolean
}) {
  const [error, set] = useState(''),
    [pending, wait] = useState(false)
  return (
    <>
      <Button
        disabled={pending || disabled}
        variant={secondary ? 'soft' : 'primary'}
        onClick={async () => {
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
      {error && <p role="alert">{error}</p>}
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
      {error && <p role="alert">{error}</p>}
      <Button type="submit" variant="primary" className="justify-self-start" disabled={pending}>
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
    <label className="flex items-center gap-2 min-h-9 cursor-pointer">
      <input
        className="size-5 min-h-0 accent-[#183f39]"
        type="checkbox"
        name={name}
        defaultChecked={checked}
        value={value}
      />
      {label}
    </label>
  )
}
