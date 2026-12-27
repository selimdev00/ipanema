import { useState } from 'react'
import { Action, Field } from '../../shared/ui'
import { save } from '../../shared/api'
export function Auth({ customer = false }: { customer?: boolean }) {
  const [phone, set] = useState(customer ? '+79990000002' : '+79990000001'),
    [code, enter] = useState('0000')
  return (
    <div className="grid gap-4">
      <Field label="Телефон" type="tel" value={phone} onChange={(e) => set(e.target.value)} />
      <Field
        label="Код из СМС · в демо 0000"
        value={code}
        onChange={(e) => enter(e.target.value)}
      />
      <Action run={() => save('login', { phone, code })}>Войти</Action>
    </div>
  )
}
