import { test, expect } from '@playwright/test'

// The documentation (/docs): the menu, the redirects from the old pages, and the "On this page" column.

test('/en/docs lists the shared topics and links to each mode', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/en/docs')
  const menu = page.getByRole('navigation', { name: 'Documentation menu' })
  await expect(menu).toBeVisible()
  for (const id of ['ocr', 'genetic', 'books']) {
    await expect(menu.locator(`a[href="/en/docs/modes/${id}"]`)).toBeVisible()
    await expect(page.getByTestId(`docs-mode-${id}`)).toBeVisible()
  }
  await menu.locator('a[href="/en/docs/modes/genetic/data-format"]').click()
  await expect(page).toHaveURL(/\/en\/docs\/modes\/genetic\/data-format$/)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('TEI format for the genetic edition')
  await expect(menu.locator('a[aria-current="page"]')).toHaveCount(1)
})

test('the old /help and /documentation pages redirect', async ({ page }) => {
  await page.goto('/ja/help')
  await expect(page).toHaveURL(/\/ja\/docs$/)
  await page.goto('/ja/help#mode-genetic')
  await expect(page).toHaveURL(/\/ja\/docs\/modes\/genetic$/)
  await page.goto('/en/documentation')
  await expect(page).toHaveURL(/\/en\/docs\/modes\/ocr\/data-format$/)
})

test('"On this page" shows on a wide screen, and a select box replaces the menu on a phone', async ({ page }) => {
  const url = '/ja/docs/modes/ocr/using'
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto(url)
  const toc = page.getByRole('navigation', { name: 'このページの内容' })
  await expect(toc).toBeVisible()
  await expect(toc.getByRole('link').first()).toBeVisible()
  await expect(page.getByTestId('docs-select')).toBeHidden()

  await page.setViewportSize({ width: 390, height: 844 })
  await expect(toc).toBeHidden()
  await expect(page.getByRole('navigation', { name: 'ドキュメントの目次' })).toBeHidden()
  await expect(page.getByTestId('docs-select')).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
})
