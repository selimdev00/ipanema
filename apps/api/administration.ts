import { subscriptionSchema } from '../../packages/domain/hooks.ts'
import { z } from 'zod'
import { admin } from '../../packages/contracts/index.ts'
import { settings as policySchema, enabled, type Policy } from '../../packages/domain/policy.ts'

import { validate, requireThat as check } from '../../packages/domain/pricing.ts'
import type { Tx } from '../../packages/database/db.ts'
export async function createBusiness(t: Tx, actor: string, p: Record<string, unknown>) {
  const name = z.string().trim().min(1).max(80).parse(p.name)
  const [row] = await t`insert into businesses(name) values(${name}) returning id`
  await t`insert into memberships values(${row.id},${actor})`
  await t`insert into sites(biz,name) values(${row.id},'Основная')`
  await t`insert into subscriptions(biz) values(${row.id})`
  return row
}

export async function configure(
  t: Tx,
  biz: string,
  policy: Policy,
  op: string,
  p: Record<string, unknown>,
) {
  if (op === 'subscription') {
    enabled(policy, 'hooks')
    return subscription(t, biz, p)
  }
  if (op === 'policy') {
    const a = policySchema.parse(p)
    const [existing] = await t`select zone,currency from businesses where id=${biz} for update`
    if (existing.zone !== a.zone || existing.currency !== a.currency)
      check(
        !(await t`select 1 from bookings where biz=${biz} limit 1`).length,
        'После первой брони валюта и часовой пояс фиксируются',
        409,
      )
    await t`update businesses set zone=${a.zone},currency=${a.currency},policy=${t.json(a.policy)} where id=${biz}`
    return { ok: true }
  }
  check(op === 'admin', 'Нет доступа', 403)
  const a = admin.parse(p)
  if (['site', 'editSite', 'deleteSite'].includes(a.action)) enabled(policy, 'locations')
  if (['promo', 'createPromo', 'editPromo', 'deletePromo'].includes(a.action))
    enabled(policy, 'discounts')
  if (a.action === 'retry' || a.action === 'hooks') enabled(policy, 'hooks')
  if (a.action === 'hall' && !policy.flags.locations) {
    const [site] = a.id
      ? await t`select site as id from halls where id=${a.id} and biz=${biz}`
      : await t`select id from sites where biz=${biz} order by name limit 1`
    a.site = site?.id
  }
  // Commands locks the company row before any changes to sites, halls or promotions.
  if (a.action === 'archiveHall') {
    if (a.archived)
      check(
        !(
          await t`select 1 from bookings where biz=${biz} and hall=${a.id} and status!='cancelled' and ends>now() limit 1`
        ).length,
        'Сначала перенесите или отмените текущие и будущие брони.',
        409,
      )
    const rows =
      await t`update halls set archived=${a.archived} where biz=${biz} and id=${a.id} returning id`
    check(rows.length, 'Зал не найден', 404)
    await t`update businesses set hall_revision=hall_revision+1 where id=${biz}`
    return { ok: true }
  }
  if (a.action === 'archiveSubscription') {
    enabled(policy, 'hooks')
    const rows =
      await t`update subscriptions set archived=${a.archived},enabled=false where biz=${biz} and id=${a.id} returning id`
    check(rows.length, 'Подписка не найдена', 404)
    return { ok: true }
  }
  if (a.action === 'deleteSite') {
    const sites = await t`select id from sites where biz=${biz}`
    check(
      sites.some((s) => s.id === a.id.toLowerCase()),
      'Филиал не найден',
      404,
    )
    check(sites.length > 1, 'У компании должен остаться хотя бы один филиал', 409)
    check(
      !(await t`select 1 from halls where biz=${biz} and site=${a.id} limit 1`).length,
      'Сначала перенесите залы в другой филиал',
      409,
    )
    await t`delete from sites where biz=${biz} and id=${a.id}`
    return { ok: true }
  }
  if (a.action === 'editSite') {
    const rows =
      await t`update sites set name=${a.name} where biz=${biz} and id=${a.id} returning id`
    check(rows.length, 'Филиал не найден', 404)
    return { ok: true, id: a.id }
  }
  if (a.action === 'deletePromo') {
    const rows = await t`delete from promos where biz=${biz} and id=${a.id} returning id`
    check(rows.length, 'Промокод не найден', 404)
    return { ok: true }
  }
  if (a.action === 'editPromo' || a.action === 'createPromo') {
    const code = a.code.toUpperCase()
    const [existing] = await t`select id from promos where biz=${biz} and code=${code}`
    check(
      !existing || (a.action === 'editPromo' && existing.id === a.id.toLowerCase()),
      'Такой промокод уже есть. Укажите другой код.',
      409,
    )
    const [row] =
      a.action === 'editPromo'
        ? await t`update promos set code=${code},discount=${t.json(a.discount)},until=${a.until} where biz=${biz} and id=${a.id} returning id`
        : await t`insert into promos(biz,code,discount,until) values(${biz},${code},${t.json(a.discount)},${a.until}) returning id`
    check(row, 'Промокод не найден', 404)
    return { ok: true, id: row.id }
  }
  if (a.action === 'site') {
    const [site] = await t`insert into sites(biz,name) values(${biz},${a.name}) returning id`
    return { ok: true, id: site.id }
  }
  if (a.action === 'hall') {
    validate(a.config)
    if (a.id) {
      const [old] = await t`select site from halls where biz=${biz} and id=${a.id} and not archived`
      check(old, 'Зал не найден', 404)
      if (old.site !== a.site)
        check(
          !(
            await t`select 1 from bookings where biz=${biz} and hall=${a.id} union all select 1 from ledger where biz=${biz} and hall=${a.id} limit 1`
          ).length,
          'У зала есть история бронирований или оплат. Создайте новый зал в другом филиале.',
          409,
        )
    }
    if (a.id) {
      const rows =
        await t`update halls set site=${a.site},name=${a.name},config=${t.json(a.config)} where biz=${biz} and id=${a.id} returning id`
      check(rows.length, 'Зал не найден', 404)
    } else {
      const [hall] =
        await t`insert into halls(biz,site,name,config) values(${biz},${a.site},${a.name},${t.json(a.config)}) returning id`
      a.id = hall.id
    }
    await t`update businesses set hall_revision=hall_revision+1 where id=${biz}`
    return { ok: true, id: a.id }
  }
  if (a.action === 'promo')
    await t`insert into promos(biz,code,discount,until) values(${biz},${a.code.toUpperCase()},${t.json(a.discount)},${a.until}) on conflict(biz,code) do update set discount=excluded.discount,until=excluded.until`
  if (a.action === 'hooks') await t`update businesses set enabled=${a.enabled} where id=${biz}`
  if (a.action === 'retry') {
    const rows =
      await t`update events set published=null,delivered=null,exhausted=false,next_try=now(),attempts=0,error=null where biz=${biz} and id=${a.id} returning id`
    check(rows.length, 'Событие не найдено', 404)
  }
  return { ok: true }
}

async function subscription(t: Tx, biz: string, input: unknown) {
  const a = subscriptionSchema.parse(input)
  const rows = a.id
    ? await t`update subscriptions set name=${a.name},enabled=${a.enabled},target=${a.target},types=${a.types},timeout=${a.timeout},attempts=${a.attempts},backoff=${a.backoff} where id=${a.id} and biz=${biz} and not archived returning id`
    : await t`insert into subscriptions(biz,name,enabled,target,types,timeout,attempts,backoff) values(${biz},${a.name},${a.enabled},${a.target},${a.types},${a.timeout},${a.attempts},${a.backoff}) returning id`
  check(rows.length, 'Подписка не найдена', 404)
  return rows[0]
}
