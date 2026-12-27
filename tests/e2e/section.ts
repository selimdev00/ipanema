import type { Page } from '@playwright/test'
export async function section(page: Page, name: string) {
  if (page.viewportSize()!.width < 1024) {
    await page.getByRole('button', { name: 'Разделы' }).click()
    await page.getByRole('link', { name, exact: true }).click()
  } else await page.getByRole('tab', { name, exact: true }).click()
}
