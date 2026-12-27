import { section as goToSection } from './section'
import { test, expect } from '@playwright/test'

test.use({ timezoneId: 'America/Los_Angeles', hasTouch: true })
test('tenant dates, responsive filters and keyboard disclosures', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-26T23:30:00Z'))
  await page.goto('/')
  await page.getByRole('button', { name: 'Войти' }).click()
  await goToSection(page, 'Аналитика')
  const from = page.getByRole('button', { name: /^С · / })
  await expect(from).toHaveText('27.12.2026')
  await expect(page.getByRole('button', { name: /^По · / })).toHaveText('02.01.2027')
  for (const width of [1440, 768, 390, 320]) {
    await page.setViewportSize({ width, height: 820 })
    const controls = page.locator('section button').filter({ hasNotText: 'Отметить возврат' })
    const boxes = await controls.evaluateAll((es) =>
      es.slice(0, 4).map((e) => [e.getBoundingClientRect().top, e.getBoundingClientRect().height]),
    )
    expect(
      await page
        .locator('section [role=combobox] span')
        .evaluateAll((nodes) => nodes.every((el) => el.clientWidth >= el.scrollWidth)),
    ).toBe(true)
    expect(boxes.map((b) => b[1])).toEqual([44, 44, 44, 44])
    expect(new Set(boxes.map((b) => b[0])).size).toBe(width >= 768 ? 1 : width === 390 ? 2 : 4)
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
  }
  await from.tap()
  await expect(page.getByRole('button', { pressed: true })).toBeFocused()
  await page.keyboard.press('PageDown')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('alert')).toContainText('раньше')
  await expect(from).toBeFocused()
  await from.press('Enter')
  await page.keyboard.press('PageUp')
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('Enter')
  await expect(from).toHaveText('28.12.2026')
  await expect(page.getByText(/Выручка/)).toBeVisible()
  await goToSection(page, 'Настройки')
  const limits = page.getByRole('button', { name: /Лимиты/ })
  await limits.press('Space')
  const field = page.locator('[name="limit.calendar"]')
  await field.fill('77')
  await limits.press('Enter')
  await expect(limits).toHaveAttribute('aria-expanded', 'false')
  await limits.tap()
  await expect(field).toHaveValue('77')
  await goToSection(page, 'Промокоды')
  await page.getByRole('button', { name: 'Добавить промокод' }).click()
  await page.getByRole('button', { name: /Действует до/ }).tap()
  await page.keyboard.press('Escape')
  await page.keyboard.press('Escape')
  await goToSection(page, 'Интеграции')
  const crm = page.getByRole('button', { name: /Учебная CRM/ })
  await crm.press('Enter')
  await expect(crm).toHaveAttribute('aria-expanded', 'true')
  await crm.press('Space')
  await expect(crm).toHaveAttribute('aria-expanded', 'false')
})

test('customer duration survives date changes and nested picker returns focus', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/b/11111111-1111-4111-8111-111111111111')
  const duration = page.getByRole('combobox', { name: 'Длительность' })
  await duration.tap()
  await page.getByRole('option', { name: '90 мин', exact: true }).tap()
  await page.getByLabel('Вперёд').tap()
  const slot = page.locator('section button').first()
  await slot.tap()
  const picker = page.getByRole('dialog').getByRole('button', { name: /^Дата ·/ })
  const hall = page.getByRole('dialog').getByRole('combobox', { name: 'Зал' })
  await hall.tap()
  await expect(page.getByRole('listbox')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(hall).toBeFocused()
  await picker.tap()
  await expect(page.getByRole('button', { pressed: true })).toBeFocused()
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Escape')
  await expect(picker).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(slot).toBeFocused()
  await expect(duration).toHaveText('90 мин')
})
test('first studio form validates and reports service errors without losing input', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 680 })
  await page.route('**/api/v2/session', (route) =>
    route.fulfill({ json: { phone: '+79990000001', businesses: [] } }),
  )
  await page.route('**/api/v2/businesses', (route) =>
    route.fulfill({ status: 503, json: { error: 'Сервис недоступен' } }),
  )
  await page.goto('/')
  const field = page.getByLabel('Название компании')
  await field.fill('  ')
  await field.press('Enter')
  await expect(page.getByRole('alert')).toHaveText('Введите название компании')
  await field.fill('Студия танцев')
  await field.press('Enter')
  await expect(page.getByRole('alert')).toHaveText('Сервис недоступен')
  await expect(field).toHaveValue('Студия танцев')
  await expect(page.getByRole('button', { name: 'Создать компанию' })).toBeEnabled()
})
