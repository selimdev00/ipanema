import { section as goToSection } from './section'
import { test, expect } from '@playwright/test'
for (const width of [1440, 390])
  test('booking ' + width, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 900 })
    page.on('pageerror', console.error)
    await page.goto('/')
    await page.getByText('Войти', { exact: true }).click()
    await expect(page.getByTestId('calendar-track')).toHaveCount(31)
    await page.screenshot({
      animations: 'disabled',
      path: testInfo.outputPath('admin' + width + '.png'),
    })
    const reservation = page.getByTestId('reservation').first()
    const slots = Number(await reservation.getAttribute('data-slots'))
    await expect(reservation).toHaveCSS('width', slots * 42 + 'px')
    await reservation.click()
    await expect(page.getByText('Управление бронью')).toBeVisible()
    await page.keyboard.press('Escape')
    await goToSection(page, 'Залы и тарифы')
    await page.getByText('Добавить зал', { exact: false }).first().click()
    await expect(page.getByText('Новый зал')).toBeVisible()
    await page.keyboard.press('Escape')
    await goToSection(page, 'Аналитика')
    await expect(page.getByText(/Выручка/)).toBeVisible()
    await page.context().clearCookies()
    await page.goto('/b/11111111-1111-4111-8111-111111111111')
    await page.getByLabel('Вперёд').click()
    await page.locator('section button').first().click()
    await page.getByLabel('Телефон').fill('+79' + Date.now().toString().slice(-9))
    await page.getByText('Войти', { exact: true }).click()
    await expect(page.getByText('Подтвердить бронь')).toBeEnabled()
    await page.screenshot({
      animations: 'disabled',
      path: testInfo.outputPath('customer' + width + '.png'),
    })
    await page.getByText('Подтвердить бронь').click()
    await expect(page.getByText('Бронь подтверждена')).toBeVisible()
    await page.getByText('Готово').click()
    await page.getByText('Мои брони').click()
    const rows = page.getByTestId('customer-booking')
    await expect(rows).toHaveCount(1)
    await page.goto('/b/22222222-2222-4222-8222-222222222222')
    await page.getByLabel('Вперёд').click()
    await page.locator('section button').first().click()
    await page.getByText('Подтвердить бронь').click()
    await page.getByText('Готово').click()
    await page.getByText('Мои брони').click()
    await expect(rows).toHaveCount(2)
    for (const company of ['Ипанема', 'Ритм']) {
      const row = rows.filter({ hasText: company })
      page.once('dialog', (dialog) => dialog.accept())
      await row.getByRole('button', { name: 'Отменить бронь' }).click()
      await expect(row).toContainText('Отменено')
      const price = await row.locator('span').filter({ hasText: /₽/ }).boundingBox()
      const status = await row.getByText('Отменено').boundingBox()
      expect(status!.x - price!.x - price!.width).toBeGreaterThanOrEqual(12)
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      width,
    )
  })
