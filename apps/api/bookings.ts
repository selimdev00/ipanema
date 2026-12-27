import { enabled, validSlot } from '../../packages/domain/policy.ts'
import { randomUUID } from 'node:crypto'
import { slot, change } from '../../packages/contracts/index.ts'
import { price, requireThat as check } from '../../packages/domain/pricing.ts'
import type { Tx } from '../../packages/database/db.ts'
export const dayPlus = (date: string, n: number) => {
  const value = new Date(Date.parse(date) + 86400000 * n).toISOString()
  check(value.length === 24 && !value.startsWith('0000'), 'Проверьте дату')
  return value.slice(0, 10)
}
async function emit(t: Tx, b: import('postgres').Row, type: string) {
  const { id, biz, hall, status, starts, ends, version, payment, quote } = b
  const body = {
    type: 'booking.' + type,
    id,
    biz,
    hall,
    status,
    starts: starts.toISOString(),
    ends: ends.toISOString(),
    version,
    payment,
    total: quote.total,
  }
  await t`insert into events(biz,body,subscription) select b.id,${t.json(body)},s.id
from businesses b join subscriptions s on b.id=s.biz
where b.id=${biz} and b.enabled and (b.policy->'flags'->>'hooks')::boolean and s.enabled and ${body.type}=any(s.types)`
}
export async function reserve(
  t: Tx,
  biz: string,
  actor: string,
  staff: boolean,
  input: unknown,
  preview: boolean,
) {
  const s = slot.parse(input)
  check(staff || (!s.discount && !s.id && s.count === 1 && !s.phone), 'Нет доступа', 403)
  check(!s.id || s.count === 1, 'Переносите по одной записи')
  check(!(s.promo && s.discount), 'Выберите одну скидку')
  const [h] =
    await t`select h.*,b.zone,b.policy from halls h join businesses b on b.id=h.biz where h.id=${s.hall} and h.biz=${biz} and not h.archived for share of h,b`
  check(h, 'Зал не найден', 404)
  validSlot(h.policy, s)
  const [old] = s.id
    ? await t`select * from bookings where biz=${biz} and id=${s.id} and status!='cancelled' for update`
    : []
  check(!s.id || old, 'Бронь недоступна', 409)
  const phone = old?.phone ?? s.phone ?? actor
  const [promo] = s.promo
    ? await t`select discount,until::text from promos where biz=${biz} and code=${s.promo.toUpperCase()}`
    : []
  const series = s.count > 1 ? randomUUID() : null
  const rows = []
  for (let i = 0; i < s.count; i++) {
    const date = dayPlus(s.date, i * 7 * h.policy.repeatWeeks)
    check(!s.promo || (promo && promo.until >= date), 'Промокод недействителен · ' + date)
    const quote = price(h.config, date, s.start, s.duration, promo?.discount ?? s.discount)
    const [time] =
      await t`select (${date}::date+${s.start}*interval '1 minute') at time zone ${h.zone} as a`
    const a = time.a as Date,
      b = new Date(+a + 60000 * s.duration)
    check(+a >= Date.now(), 'Выберите будущее время · ' + date)
    const busy =
      await t`select 1 from bookings where biz=${biz} and hall=${s.hall} and status!='cancelled' and id is distinct from ${s.id ?? null}::uuid and starts<${b} and ends>${a}`
    rows.push({ date, a, b, quote, busy: !!busy.length })
  }
  if (preview) return rows
  check(!rows.some((r) => r.busy), 'Время уже занято', 409)
  check(
    rows.every((r, i) => r.quote.total === s.prices?.[i]),
    'Обновите стоимость',
    409,
  )
  check(
    !old || old.payment !== 'paid' || old.quote.total === rows[0].quote.total,
    'Сумма оплаченной брони изменится. Оформите возврат.',
    409,
  )
  await t`insert into users values(${phone}) on conflict do nothing`
  const ids = []
  for (const { a, b, quote } of rows) {
    const [booking] = old
      ? await t`update bookings set hall=${s.hall},starts=${a},ends=${b},quote=${t.json(quote)},version=version+1 where biz=${biz} and id=${old.id} returning *`
      : await t`insert into bookings(biz,hall,phone,series,starts,ends,quote) values(${biz},${s.hall},${phone},${series},${a},${b},${t.json(quote)}) returning *`
    await emit(t, booking, old ? 'updated' : 'created')
    ids.push(booking.id)
  }
  return { ids }
}
export async function modify(
  t: Tx,
  biz: string,
  actor: string,
  staff: boolean,
  input: unknown,
  external = false,
) {
  const { id, action } = change.parse(input)
  const [{ policy }] = await t`select policy from businesses where id=${biz} for share`
  const many = action === 'remaining'
  if (many) {
    check(staff, 'Нет доступа', 403)
    enabled(policy, 'series')
  }
  // Lock the entire series in stable order before evaluating its moving time boundary.
  const locked = await t`select * from bookings where biz=${biz} and
    (id=${id} or (${many} and series=(select series from bookings where biz=${biz} and id=${id})))
    order by id for update`
  const base = locked.find((row) => row.id === id)
  check(base, 'Не найдено', 404)
  check(
    staff ||
      (!external && action === 'cancel' && actor === base.phone) ||
      (external && ['confirmed', 'arrived', 'cancel'].includes(action)),
    'Нет доступа',
    403,
  )
  if (action === 'paid' || action === 'refunded') enabled(policy, 'payments')
  if (!staff && !external)
    check(+base.starts > Date.now() + policy.cancelHours * 3600000, 'Срок отмены истёк', 409)
  const list = locked.filter(
    (row) => row.id === id || (row.status !== 'cancelled' && row.starts >= base.starts),
  )
  for (const b of list) {
    const paid = action === 'paid',
      refund = action === 'refunded'
    check(b.status !== 'cancelled' || refund, 'Бронь отменена', 409)
    if (paid || refund) {
      check(paid ? b.payment !== 'paid' : b.payment === 'paid', 'Проверьте статус оплаты', 409)
      await t`insert into ledger(biz,booking,amount) values(${biz},${b.id},${b.quote.total * (paid ? 1 : -1)})`
    }
    const status = paid || refund ? b.status : action === 'cancel' || many ? 'cancelled' : action
    const [next] =
      await t`update bookings set payment=${paid || refund ? action : b.payment},status=${status},version=version+1 where biz=${biz} and id=${b.id} returning *`
    if (!external) await emit(t, next, action === 'cancel' || many ? 'cancelled' : 'updated')
  }
  return { ok: true }
}
