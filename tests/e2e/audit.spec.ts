import { randomUUID } from 'node:crypto'
import { test, expect } from '@playwright/test'
import { section } from './section'

test('staff session loss never renders private controls on public rows', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (err) => errors.push(err.message))
  await page.goto('/')
  await page.getByRole('button', { name: 'Войти' }).click()
  await expect(page.getByTestId('reservation').first()).toBeVisible()
  await page.context().clearCookies()
  await page.getByRole('button', { name: 'Вперёд' }).click()
  await expect(page.getByRole('button', { name: 'Войти' })).toBeVisible()
  expect(errors).toEqual([])
})

test('landscape company menu, reload, history, dirty editor and archives', async ({ page }) => {
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const open = () => button('Разделы').click()
  await page.setViewportSize({ width: 720, height: 320 })
  await page.goto('/')
  await page.getByLabel('Телефон').fill('+77' + Date.now().toString().slice(-9))
  await button('Войти').click()
  await page.getByLabel('Название компании').fill('Альфа')
  await button('Создать компанию').click()
  await button('Альфа').click()
  await button('Новая компания').click()
  await page.getByLabel('Название компании').fill('Бета')
  await button('Создать компанию').scrollIntoViewIfNeeded()
  await expect(button('Создать компанию')).toBeInViewport({ ratio: 0.99 })
  await button('Создать компанию').click()
  await expect(button('Бета')).toBeVisible()
  await page.setViewportSize({ width: 390, height: 820 })
  await section(page, 'Филиалы')
  await page.reload()
  await expect(button('Бета')).toBeVisible()
  await button('Изменить Основная').click()
  await page.getByLabel('Название филиала').fill('Черновик')
  page.once('dialog', (d) => d.dismiss())
  await page.keyboard.press('Escape')
  await expect(page.getByLabel('Название филиала')).toHaveValue('Черновик')
  page.once('dialog', (d) => d.accept())
  await button('Закрыть').click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await button('Бета').click()
  await button('Альфа').click()
  await expect(button('Альфа')).toBeVisible()
  await page.goBack()
  await expect(button('Бета')).toBeVisible()
  await open()
  await page.getByRole('link', { name: 'Интеграции' }).click()
  page.once('dialog', (d) => d.accept())
  await button('В архив').click()
  await page.getByRole('button', { name: /Архив подписок/ }).click()
  await button('Восстановить').click()
  await expect(page.getByText(/CRM · mock · Отключена/)).toBeVisible()
  await section(page, 'Настройки')
  await page.getByRole('combobox', { name: 'Шаг расписания' }).click()
  await page.getByRole('option', { name: '60 минут' }).click()
  const saved = page.waitForResponse((r) => r.url().endsWith('/policy') && r.status() === 200)
  await button('Сохранить настройки').click()
  await saved
  await section(page, 'Залы и тарифы')
  await button('+ Добавить зал').click()
  await page.getByLabel('Название', { exact: true }).fill('Танцы')
  await button('+ Добавить тариф').click()
  await page.getByRole('combobox', { name: 'С', exact: true }).click()
  await page.getByRole('option', { name: '17:30' }).click()
  await page.getByLabel('От скольких минут').fill('90')
  await button('Сохранить').click()
  await page.getByRole('button', { name: /Танцы/ }).click()
  await expect(page.getByRole('combobox', { name: 'С', exact: true })).toHaveText('17:30')
  await expect(page.getByLabel('От скольких минут')).toHaveValue('90')
  await page.keyboard.press('Escape')
  page.once('dialog', (d) => d.accept())
  await button('В архив').click()
  await page.getByRole('button', { name: /Архив залов/ }).click()
  await button('Восстановить').click()
  await expect(page.getByRole('button', { name: /Танцы/ })).toBeVisible()
})

test('removed locations reset calendar and analytics filters', async ({ page }) => {
  await page.goto('/')
  await page.getByLabel('Телефон').fill('+76' + Date.now().toString().slice(-9))
  const click = (name: string) => page.getByRole('button', { name, exact: true }).click()
  await click('Войти')
  await page.getByLabel('Название компании').fill('Фильтры')
  await click('Создать компанию')
  await expect(page.getByRole('heading', { name: 'Залы и тарифы' })).toBeVisible()
  const company = new URL(page.url()).searchParams.get('company')
  const path = '/api/v2/businesses/' + company + '/locations'
  for (const name of ['Расписание', 'Аналитика']) {
    const created = await page.request.post(path, {
      data: { name: 'Временный' },
      headers: { 'Idempotency-Key': randomUUID() },
    })
    expect(created.status()).toBe(201)
    await page.reload()
    await section(page, name)
    const picker = page.getByRole('combobox', { name: 'Филиал' })
    await picker.click()
    await page.getByRole('option', { name: 'Временный' }).click()
    await expect(picker).toHaveText('Временный')
    const del = await page.request.delete(path + '/' + (await created.json()).id, {
      headers: { 'Idempotency-Key': randomUUID() },
    })
    expect(del.ok()).toBe(true)
    await expect(picker).toHaveText('Все филиалы', { timeout: 12500 })
  }
})
test('find an older failed delivery and retry it', async ({ page }) => {
  await page.goto('/#events')
  let retried = false
  await page.route('**/api/v2/businesses/*/settings*', async (route) => {
    const params = new URL(route.request().url()).searchParams
    const old = params.get('offset') === '30' || params.get('failed') === 'true'
    const resp = await route.fetch()
    const data = await resp.json()
    const event = {
      id: '11111111-1111-4111-8111-111111111112',
      subscription: data.subscriptions[0].id,
      body: { type: 'booking.created', id: 'ab123456' },
      history: [],
      exhausted: old && !retried,
      delivered: old && !retried ? null : new Date().toISOString(),
      error: '503',
    }
    await route.fulfill({ json: { ...data, events: retried ? [] : [event], moreEvents: !old } })
  })
  await page.route('**/api/v2/businesses/*/events/*/retries', async (route) => {
    retried = true
    await route.fulfill({ status: 202, json: { ok: true } })
  })
  await page.getByRole('button', { name: 'Войти' }).click()
  const retry = page.getByRole('button', { name: 'Повторить', exact: true })
  await expect(page.getByText('Доставлено', { exact: true })).toBeVisible()
  await expect(retry).toHaveCount(0)
  await page.getByRole('button', { name: 'Далее' }).click()
  await expect(retry).toBeVisible()
  await page.getByRole('button', { name: 'Назад' }).click()
  await page.getByLabel('Только неудачные доставки').check()
  await retry.click()
  await expect(page.getByText('Нет неудачных доставок.')).toBeVisible()
  expect(retried).toBe(true)
})
