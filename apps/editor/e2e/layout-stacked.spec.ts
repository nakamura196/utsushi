import { test, expect, type Page } from '@playwright/test'

// The text below the image: every panel scrolls inside its own height, and the border between the two moves.

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    try {
      window.localStorage.setItem('ocr.engineId', 'tesseract')
      window.localStorage.setItem('tei-editor-intro-dismissed', '1')
    } catch {
      /* ignore */
    }
  })
})

/** Scrolls the panel to its end and says whether its last element is then inside the window. */
const reachesEnd = (page: Page, panel: string) =>
  page.getByTestId(panel).evaluate((e) => {
    e.scrollTop = e.scrollHeight
    return e.lastElementChild!.getBoundingClientRect().bottom <= window.innerHeight
  })

for (const [name, width, height, layout] of [
  ['stacked', 1280, 640, 'stacked'],
  ['auto in a narrow window', 800, 640, 'auto'],
] as const) {
  test(`${name}: the settings and the text scroll, and the border moves`, async ({ page }) => {
    await page.setViewportSize({ width, height })
    await page.addInitScript((l) => window.localStorage.setItem('tei-editor-layout', l), layout)
    await page.goto('/ja/editor?sample=english&page=1')
    const text = page.getByTestId('text-panel')
    await expect(text).toBeVisible()
    const box = async () => (await text.boundingBox())!
    expect((await box()).y + (await box()).height).toBeLessThanOrEqual(height)

    // The last line of the page can be reached.
    const last = page.locator('[data-line-key]').last()
    await last.scrollIntoViewIfNeeded()
    await expect(last).toBeInViewport()

    await page.getByTestId('left-tab-settings').click()
    expect(await reachesEnd(page, 'settings-panel')).toBe(true)

    // Dragging the border up makes the text taller; a double click brings the usual height back.
    const before = (await box()).height
    const splitter = page.getByTestId('pane-splitter-rows')
    await expect(page.getByTestId('pane-splitter')).toBeHidden()
    const s = (await splitter.boundingBox())!
    await page.mouse.move(s.x + s.width / 2, s.y + s.height / 2)
    await page.mouse.down()
    await page.mouse.move(s.x + s.width / 2, s.y - 120, { steps: 4 })
    await page.mouse.up()
    expect((await box()).height).toBeGreaterThan(before + 80)
    await page.reload()
    await expect(text).toBeVisible()
    await expect.poll(async () => (await box()).height).toBeGreaterThan(before + 80)
    await splitter.dblclick()
    await expect.poll(async () => Math.abs((await box()).height - before)).toBeLessThan(2)
  })
}

test('side by side, the text keeps the full height', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 640 })
  await page.goto('/ja/editor?sample=english&page=1')
  await expect(page.getByTestId('pane-splitter')).toBeVisible()
  await expect(page.getByTestId('pane-splitter-rows')).toBeHidden()
  const text = (await page.getByTestId('text-panel').boundingBox())!
  expect(Math.round(text.y + text.height)).toBe(640)
})

test('turning the page while the image viewer is still loading leaves one image', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 640 })
  await page.addInitScript(() => window.localStorage.setItem('tei-editor-layout', 'stacked'))
  let load = () => {}
  const held = new Promise<void>((resolve) => (load = resolve))
  await page.route(/openseadragon[^/]*\.js/, async (route) => {
    await held
    await route.continue()
  })
  await page.goto('/ja/editor?sample=english&page=1')
  await expect(page.getByTestId('text-panel')).toBeVisible()
  await page.getByTestId('next-page-button').click()
  load()
  const viewers = page.locator('.openseadragon-container:not(.navigator *)')
  await expect(viewers.first()).toBeVisible()
  await page.waitForTimeout(500)
  await expect(viewers).toHaveCount(1)
})
