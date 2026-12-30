import { test, expect, type Page } from '@playwright/test'

const open = async (page: Page, labels: 'on' | 'off', height = 900) => {
  await page.setViewportSize({ width: 1280, height })
  await page.goto('/ja/editor?sample=english&page=1')
  await page.getByTestId('left-tab-settings').click()
  await page.getByRole('group', { name: '左メニューの文字' }).getByRole('button', { name: labels === 'off' ? '絵だけにする' : '表示', exact: true }).click()
}
const rail = (page: Page) => page.locator('nav[data-labels]')
const buttons = (page: Page) =>
  rail(page).evaluate((nav) =>
    [...nav.children].map((e) => {
      const b = e.getBoundingClientRect()
      const i = e.querySelector('svg, img')!.getBoundingClientRect()
      return { top: b.top, height: b.height, iconOffCentre: Math.abs(i.top + i.height / 2 - (b.top + b.height / 2)) }
    }),
  )

test('without the names the buttons stay where they were, with the icon in the middle', async ({ page }) => {
  await open(page, 'on')
  const named = await buttons(page)
  const wide = (await rail(page).boundingBox())!.width
  await open(page, 'off')
  const icons = await buttons(page)
  expect(icons.map(({ top, height }) => ({ top, height }))).toEqual(named.map(({ top, height }) => ({ top, height })))
  for (const b of icons) expect(b.iconOffCentre).toBeLessThan(1)
  expect((await rail(page).boundingBox())!.width).toBeLessThan(wide * 0.6)
  // In a low window they keep their size: the menu scrolls instead.
  await page.setViewportSize({ width: 1280, height: 300 })
  expect((await buttons(page)).map((b) => b.height)).toEqual(named.map((b) => b.height))
})

test('an edit is counted on the save button and moves nothing', async ({ page }) => {
  await open(page, 'on')
  await page.getByTestId('left-tab-text').click()
  const save = page.getByTestId('save-button')
  const before = await buttons(page)
  await expect(save).not.toContainText('未保存')
  for (const n of [1, 2]) {
    const line = page.locator('[data-line-key]').first()
    await line.locator('p').first().dblclick()
    await line.locator('textarea').fill(`edited ${n}`)
    await line.locator('textarea').press('Enter')
    await expect(save).toContainText(`未保存 ${n}`)
  }
  expect(await buttons(page)).toEqual(before)
})

for (const labels of ['on', 'off'] as const) {
  test(`in a low window the menu scrolls without a bar (names ${labels})`, async ({ page }) => {
    await open(page, labels, 220)
    const nav = rail(page)
    // Nothing is taken from the width of the buttons.
    expect(await nav.evaluate((e) => (e as HTMLElement).offsetWidth - e.clientWidth)).toBeLessThanOrEqual(1)
    const last = page.getByTestId('left-tab-account')
    await nav.evaluate((e) => (e.scrollTop = 0))
    await expect(last).not.toBeInViewport({ ratio: 1 })
    await nav.hover()
    await page.mouse.wheel(0, 1000)
    await expect(last).toBeInViewport({ ratio: 1 })
    await last.click()
    await expect(last).toHaveAttribute('aria-pressed', 'true')
  })
}
