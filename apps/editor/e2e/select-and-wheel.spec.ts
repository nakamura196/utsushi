import { test, expect, type Page } from '@playwright/test'

const open = async (page: Page) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.goto('/ja/editor?sample=english&page=1')
  await expect(page.locator('.a9s-gl-canvas')).toHaveCount(1)
}
const choose = async (page: Page, group: string, name: string) => {
  await page.getByTestId('left-tab-settings').click()
  await page.getByRole('group', { name: group, exact: true }).getByRole('button', { name }).click()
  await page.getByTestId('left-tab-text').click()
}

test('a selected line does not look like one under the pointer', async ({ page }) => {
  await open(page)
  const line = (i: number) => page.locator('[data-line-key]').nth(i)
  const look = (i: number) => line(i).evaluate((e) => [getComputedStyle(e).backgroundColor, getComputedStyle(e).boxShadow].join())
  await line(1).click()
  await line(3).hover()
  await page.waitForTimeout(400) // the colors change gradually
  const [selected, hovered] = [await look(1), await look(3)]
  expect(selected.split(',').slice(0, 3)).not.toEqual(hovered.split(',').slice(0, 3))
})

test('with the narrowest spacing the details are beside the text', async ({ page }) => {
  await open(page)
  await choose(page, '行間', '小')
  const line = page.locator('[data-line-key]').first()
  const [box, text, meta] = [await line.boundingBox(), await line.locator('p').boundingBox(), await line.getByTestId('line-meta').boundingBox()]
  expect(box!.height).toBeLessThan(34)
  expect(meta!.x).toBeGreaterThanOrEqual(text!.x + text!.width)

  // A text of two rows takes two, not three: the details are beside its last row.
  const place = async (chars: number) => {
    await line.locator('p').dblclick()
    await line.locator('textarea').fill('永'.repeat(chars))
    await line.locator('textarea').press('Enter')
    return (await line.boundingBox())!.height
  }
  const perRow = Math.floor(((await line.boundingBox())!.width - 50) / 16)
  const [one, two] = [await place(5), await place(perRow + 5)]
  expect(two - one).toBeGreaterThan(15)
  expect(two - one).toBeLessThan(30)

  // Beside the text is still a place to start editing.
  await place(5)
  const now = (await line.boundingBox())!
  await page.mouse.dblclick(now.x + now.width / 2, now.y + now.height / 2)
  await expect(line.locator('textarea')).toBeVisible()
})

test('the wheel moves the image when the setting says so, and Ctrl still zooms', async ({ page }) => {
  await open(page)
  const image = (await page.locator('.openseadragon-canvas').first().boundingBox())!
  // The red frame in the overview: where on the page the image is, and how much of it is seen.
  const frame = async () => {
    await page.waitForTimeout(900)
    const b = (await page.locator('.navigator .displayregion').first().boundingBox())!
    return { x: b.x, y: b.y, width: b.width }
  }
  const over = () => page.mouse.move(image.x + image.width / 2, image.y + image.height / 3)
  const turn = async (x: number, y: number, key?: string) => {
    if (key) await page.keyboard.down(key)
    await page.mouse.wheel(x, y)
    if (key) await page.keyboard.up(key)
    return frame()
  }
  await over()
  for (let i = 0; i < 4; i++) await turn(0, -100)
  const zoomed = await frame()
  const side = await turn(100, 0)
  expect(side.x).toBeGreaterThan(zoomed.x + 2)
  expect(side.width).toBeCloseTo(zoomed.width, 0)

  await choose(page, '画像の上でのホイール', '上下に移動')
  await over()
  const before = await frame()
  const down = await turn(0, 200)
  expect(down.y).toBeGreaterThan(before.y + 4)
  expect(down.width).toBeCloseTo(before.width, 0)
  expect((await turn(0, 100, 'Shift')).x).toBeGreaterThan(down.x + 2)
  expect((await turn(0, 100, 'Control')).width).toBeGreaterThan(down.width + 2)
})

test('holding the + button zooms until it is let go, and a click still zooms once', async ({ page }) => {
  await open(page)
  const width = async () => {
    await page.waitForTimeout(900)
    return (await page.locator('.navigator .displayregion').first().boundingBox())!.width
  }
  await page.waitForTimeout(900)
  const hold = async (ms: number) => {
    const before = await width()
    await page.getByTitle('Zoom in').hover()
    await page.mouse.down()
    await page.waitForTimeout(ms)
    await page.mouse.up()
    return before / (await width())
  }
  const short = await hold(700)
  expect(short).toBeGreaterThan(1.3)
  expect(await hold(1500)).toBeGreaterThan(short * 1.2)
  await page.getByTitle('Zoom out').click()
  const before = await width()
  await page.getByTitle('Zoom out').click()
  expect((await width()) / before).toBeCloseTo(2, 0)
})
