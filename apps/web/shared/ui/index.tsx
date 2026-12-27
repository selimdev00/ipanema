import * as Dialog from '@radix-ui/react-dialog'
import * as Select from '@radix-ui/react-select'
import * as Tabs from '@radix-ui/react-tabs'
import * as Popover from '@radix-ui/react-popover'
import { ChevronDown, Check, X } from 'lucide-react'
import { useState, type ReactNode, type ComponentProps } from 'react'
export function Button({ className = '', ...props }: ComponentProps<'button'>) {
  return (
    <button
      type="button"
      className={
        'inline-flex items-center justify-center gap-2 rounded-lg px-3 py-2 text-sm font-medium transition-colors disabled:opacity-45 ' +
        className
      }
      {...props}
    />
  )
}
export function Field({ label, ...props }: ComponentProps<'input'> & { label: string }) {
  return (
    <label className="grid gap-1 text-sm">
      {label}
      <input {...props} />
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
      <Select.Trigger aria-label={label} className="choice flex items-center justify-between gap-2">
        <Select.Value placeholder={label} />
        <ChevronDown size={15} />
      </Select.Trigger>
      <Select.Portal>
        <Select.Content className="popup" position="popper" sideOffset={4}>
          <Select.Viewport>
            {options.map(([id, text]) => (
              <Select.Item
                key={id}
                value={id}
                className="flex items-center justify-between gap-3 p-2 rounded-md"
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
        <Popover.Content className="popup grid gap-2" sideOffset={10}>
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
      <Tabs.List className="flex overflow-x-auto gap-5">
        {items.map(([id, label]) => (
          <Tabs.Trigger className="tab" value={id} key={id}>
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
        className={secondary ? 'soft' : 'primary'}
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
