import { test, expect } from '@playwright/test'
import { randomUUID } from 'node:crypto'

for (const width of [390, 1440])
  test('new studio retains bookings and refunds ' + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 820 })
    await page.goto('/')
    const button = (name: string) => page.getByRole('button', { name, exact: true })
    const tab = (name: string) => page.getByRole('tab', { name, exact: true })
    await page.getByLabel('Телефон').fill('+78' + Date.now().toString().slice(-9))
    await button('Войти').click()
    await page.getByLabel('Название компании').fill('Студия')
    await button('Создать компанию').click()
    await button('+ Добавить зал').click()
    await page.getByLabel('Название', { exact: true }).fill('Утро')
    await button('Сохранить').click()
    await expect(page.getByRole('dialog')).toHaveCount(0)
    const biz = (await page.getByRole('link', { name: /Страница клиента/ }).getAttribute('href'))!
      .split('/')
      .pop()
    async function request(method: string, path: string, data?: object, status = 200) {
      const res = await page.request.fetch('/api/v2/businesses/' + biz + path, {
        method,
        data,
        headers: { 'Idempotency-Key': randomUUID() },
      })
      expect(res.status()).toBe(status)
      return res.json()
    }
    const date = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Moscow' }).format(
      Date.now() + 86400000,
    )
    const [hall] = (await request('GET', '/calendar?date=' + date)).halls
    const changeHours = (open: number) =>
      request('PUT', '/halls/' + hall.id, {
        name: hall.name,
        site: hall.site,
        config: { ...hall.config, open },
      })
    await changeHours(360)
    const {
      ids: [id],
    } = await request(
      'POST',
      '/bookings',
      { date, hall: hall.id, start: 390, duration: 60, prices: [100000] },
      201,
    )
    await changeHours(hall.config.open)
    await page.reload()
    await button('Вперёд').click()
    await expect.soft(page.getByTestId('reservation')).toHaveCount(1)
    await request('POST', '/bookings/' + id + '/payments', {}, 201)
    await request('DELETE', '/bookings/' + id)
    await tab('Настройки').click()
    await page.getByRole('checkbox', { name: 'Аналитика' }).uncheck()
    await button('Сохранить настройки').click()
    await expect(tab('Аналитика')).toHaveCount(0)
    await tab('Расписание').click()
    const refund = button('Отметить возврат')
    await expect(refund).toBeVisible()
    page.once('dialog', (dialog) => dialog.accept())
    await refund.click()
    await expect(page.getByRole('heading', { name: 'Возвраты за отменённые брони' })).toHaveCount(0)
    expect((await request('GET', '/settings')).refunds).toEqual([])
  })
