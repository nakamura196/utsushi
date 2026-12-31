import { test, expect } from '@playwright/test'

test('the overview and the buttons on the image can be put away, also on the next page and after a reload', async ({ page }) => {
  await page.goto('/ja/editor?sample=english&page=1')
  const overview = page.locator('.navigator')
  const buttons = page.locator('.openseadragon-container [title="Zoom in"]')
  await expect(overview).toBeVisible()
  await expect(buttons).toBeVisible()
  await page.getByTestId('left-tab-settings').click()
  const choose = (group: RegExp, name: string) => page.getByRole('group', { name: group }).getByRole('button', { name }).click()
  await choose(/全体表示/, '隠す')
  await expect(overview).toBeHidden()
  await expect(buttons).toBeVisible()
  await choose(/画像の上のボタン/, '隠す')
  await expect(buttons).toBeHidden()

  await page.getByTestId('next-page-button').click()
  await expect(page).toHaveURL(/page=2/)
  await expect(page.locator('.a9s-gl-canvas')).toHaveCount(1)
  await expect(overview).toBeHidden()
  await page.reload()
  await expect(page.locator('.a9s-gl-canvas')).toHaveCount(1)
  await expect(overview).toBeHidden()
  await expect(buttons).toBeHidden()

  await page.getByTestId('left-tab-settings').click()
  await choose(/全体表示/, '表示')
  await expect(overview).toBeVisible()
  expect((await overview.boundingBox())!.width).toBeGreaterThan(20)
})

test('an overview put away while the image changes size comes back whole', async ({ page }) => {
  await page.goto('/ja/editor?sample=english&page=1')
  await expect(page.locator('.a9s-gl-canvas')).toHaveCount(1)
  await page.getByTestId('left-tab-settings').click()
  const overview = page.getByRole('group', { name: /全体表示/ })
  await overview.getByRole('button', { name: '隠す' }).click()
  await page.setViewportSize({ width: 1100, height: 700 })
  await page.waitForTimeout(500)
  await overview.getByRole('button', { name: '表示' }).click()
  await page.waitForTimeout(500)
  expect((await page.locator('.navigator .displayregion').boundingBox())!.width).toBeGreaterThan(50)
})

test('the hidden left menu goes away after a choice, but not from under the keyboard', async ({ page }) => {
  await page.goto('/ja/editor?sample=english&page=1')
  await page.getByTestId('left-tab-settings').click()
  await page.getByRole('group', { name: '左メニュー', exact: true }).getByRole('button', { name: '隠す' }).click()
  const file = page.getByTestId('left-tab-file')
  const left = async () => (await page.locator('nav[data-labels]').boundingBox())!.x
  await page.mouse.move(600, 300)
  await expect.poll(left).toBeLessThan(-40)
  await page.getByTestId('rail-edge').hover()
  await expect.poll(left).toBe(0)
  await file.click()
  await expect(page.getByTestId('file-panel')).toBeVisible()
  await expect.poll(left).toBe(0)
  await page.mouse.move(600, 300)
  await expect.poll(left).toBeLessThan(-40)

  await file.focus()
  await page.keyboard.press('Enter')
  await expect.poll(left).toBe(0)
})

test('in a narrow window the bar has two rows, with the regions at the right', async ({ page }) => {
  await page.setViewportSize({ width: 560, height: 700 })
  await page.goto('/ja/editor?sample=english&page=1')
  const top = async (id: string) => (await page.getByTestId(id).boundingBox())!
  const [undo, next, remove, add, bar] = [await top('undo-button'), await top('next-page-button'), await top('delete-region-button'), await top('add-region-button'), await top('editor-bar')]
  const middle = (b: { y: number; height: number }) => b.y + b.height / 2
  expect(Math.abs(middle(next) - middle(add))).toBeLessThan(4)
  expect(Math.abs(middle(remove) - middle(add))).toBeLessThan(1)
  expect(middle(undo)).toBeLessThan(next.y)
  expect(bar.height).toBeLessThan(80)
  expect(bar.x + bar.width - (add.x + add.width)).toBeLessThan(16)
  // The file name follows the buttons; the page turning is next to the regions.
  const name = (await page.getByTestId('editor-bar').getByRole('heading').boundingBox())!
  const last = (await page.getByRole('button', { name: '最後に追加' }).boundingBox())!
  expect(Math.abs(middle(name) - middle(last))).toBeLessThan(4)
  expect(name.x - (last.x + last.width)).toBeLessThan(16)
  expect(remove.x - (next.x + next.width)).toBeLessThan(24)
  await expect(page.getByTestId('add-region-button')).toHaveText('領域追加', { useInnerText: true })
})

test('with a little more room the file name is over the page turning, in the middle', async ({ page }) => {
  await page.setViewportSize({ width: 660, height: 700 })
  await page.goto('/ja/editor?sample=english&page=1')
  const box = async (id: string) => (await page.getByTestId(id).boundingBox())!
  const [bar, prev, next, add] = [await box('editor-bar'), await box('prev-page-button'), await box('next-page-button'), await box('add-region-button')]
  const name = (await page.getByTestId('editor-bar').getByRole('heading').boundingBox())!
  const centre = bar.x + bar.width / 2
  expect(Math.abs(name.x + name.width / 2 - centre)).toBeLessThan(4)
  expect(Math.abs((prev.x + next.x + next.width) / 2 - centre)).toBeLessThan(4)
  expect(name.y + name.height).toBeLessThanOrEqual(next.y)
  expect(bar.height).toBeLessThan(80)
  expect(add.x).toBeGreaterThan(next.x + next.width)
})

test('the sample in the settings is as high as the lines in the list, and beside the choices if there is room', async ({ page }) => {
  await page.goto('/ja/editor?sample=english&page=1')
  const preview = page.getByTestId('text-preview')
  const height = async (row: ReturnType<typeof page.locator>) => (await row.boundingBox())!.height
  for (const name of ['中', '大', '特大']) {
    await page.getByTestId('left-tab-settings').click()
    await page.getByRole('button', { name: `行間: ${name}`, exact: true }).click()
    const sample = await height(preview.locator('> div').first())
    await page.getByTestId('left-tab-text').click()
    // The first line of the sample is short enough for one row.
    expect(Math.abs(sample - (await height(page.locator('[data-line-key]').first())))).toBeLessThan(2)
  }
  await page.getByTestId('left-tab-settings').click()
  await page.getByRole('button', { name: '行間: 小', exact: true }).click()
  expect(await height(preview.locator('> div').first())).toBeLessThan(32)
  const choices = (await page.getByRole('group', { name: '行間' }).boundingBox())!
  expect((await preview.boundingBox())!.x).toBeGreaterThan(choices.x + choices.width)
})
