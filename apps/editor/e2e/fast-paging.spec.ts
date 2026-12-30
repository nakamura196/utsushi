import { test, expect } from '@playwright/test'

// Annotorious is loaded after the first tile of a page. Turning the page meanwhile used to start it on a viewer that
// was already gone; it threw, and no page or book showed its zones again until the browser was reloaded.
test('zones still appear after the page is turned while Annotorious is loading', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  let asked = () => {}
  let load = () => {}
  const requested = new Promise<void>((resolve) => (asked = resolve))
  const held = new Promise<void>((resolve) => (load = resolve))
  await page.route(/annotorious_openseadragon[^/]*\.js/, async (route) => {
    asked()
    await held
    await route.continue()
  })
  await page.goto('/ja/editor?sample=english&page=1')
  await requested
  await page.getByTestId('next-page-button').click()
  await expect(page).toHaveURL(/page=2/)
  load()

  const zones = page.locator('.a9s-gl-canvas')
  await expect(zones).toHaveCount(1)
  await page.getByTestId('prev-page-button').click()
  await expect(page).toHaveURL(/page=1/)
  await expect(zones).toHaveCount(1)
  expect(errors).toEqual([])
})
