import { section as goToSection } from './section'
import { test, expect } from '@playwright/test'
for (const width of [320, 1440])
  test('manage locations and promotions ' + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 820 })
    await page.goto('/#locations')
    const click = (name: string) => page.getByRole('button', { name, exact: true }).click()
    await click('Войти')
    const modal = page.getByRole('dialog')
    const fit = async () =>
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
    await expect(page.getByRole('heading', { name: 'Филиалы' })).toBeVisible()
    await fit()
    await expect(page.getByRole('button', { name: 'Удалить Центр' })).toBeDisabled()
    for (const [section, noun, field] of [
      ['Филиалы', 'филиал', 'Название филиала'],
      ['Промокоды', 'промокод', 'Код'],
    ]) {
      await goToSection(page, section)
      const name = 'TEST' + Date.now()
      await click('Добавить ' + noun)
      await modal.getByLabel(field, { exact: true }).fill(name)
      await fit()
      await click('Добавить')
      await click('Изменить ' + name)
      await modal.getByLabel(field, { exact: true }).fill(name + 'X')
      if (field === 'Код') await modal.getByLabel('Скидка').fill('22')
      await click('Сохранить')
      await expect(modal).toHaveCount(0)
      await page.reload()
      await click('Удалить ' + name + 'X')
      await click('Отмена')
      await click('Удалить ' + name + 'X')
      await modal.getByRole('button', { name: 'Удалить', exact: true }).click()
      await expect(modal).toHaveCount(0)
      await expect(page.getByText(name + 'X', { exact: true })).toHaveCount(0)
      await fit()
    }
    await click('Ипанема')
    await expect(page.getByLabel('Название компании')).not.toBeVisible()
    await click('Новая компания')
    await expect(page.getByLabel('Название компании')).toBeVisible()
    await page.keyboard.press('Escape')
    await click('Выйти')
    await expect(page.getByRole('button', { name: 'Войти' })).toBeVisible()
  })
