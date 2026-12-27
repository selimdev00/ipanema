import { SaveForm, Field } from '../../shared/ui'
import { save } from '../../shared/api'
export function Auth({ customer = false }: { customer?: boolean }) {
  return (
    <SaveForm
      title="Войти"
      submit={(form) => save('login', { phone: form.get('phone'), code: form.get('code') })}
    >
      <Field
        label="Телефон"
        type="tel"
        name="phone"
        autoComplete="tel"
        required
        pattern="[+][0-9]{10,15}"
        title="Введите + и от 10 до 15 цифр"
        defaultValue={customer ? '+79990000002' : '+79990000001'}
      />
      <Field
        label="Код из СМС · в демо 0000"
        name="code"
        autoComplete="one-time-code"
        inputMode="numeric"
        required
        pattern="[0-9]{4}"
        title="Введите четыре цифры"
        defaultValue="0000"
      />
    </SaveForm>
  )
}
