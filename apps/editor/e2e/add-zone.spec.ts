import { test, expect, type Page } from '@playwright/test'
import { installOverlay, scene, clearCaption, moveTo } from './recorder'

// Demo + behavioural verification of ticket #234: a newly drawn zone's empty
// line is inserted right after the line the operator last worked at (clicked
// line / just-created line), not at the end of the list. Recorded to video for
// the changelog. Uses the bundled OCR sample (transcribed lines, local images)
// so the insertion position is visible between real text lines.

test.beforeEach(async ({ page }) => {
  await installOverlay(page)
  await page.addInitScript(() => {
    try {
      // Suppress the first-run intro banner so it doesn't cover the UI.
      window.localStorage.setItem('tei-editor-intro-dismissed', '1')
    } catch {
      /* ignore */
    }
  })
})

/** Draw a rectangle on the image canvas, in coordinates relative to the
 *  canvas centre (the sample image is height-fit and centred, so the centre
 *  of the canvas is the centre of the page image). Annotorious OSD defaults to
 *  drawingMode "click" on non-touch devices: click to start, click to finish. */
async function drawRectangle(
  page: Page,
  dx1: number,
  dy1: number,
  dx2: number,
  dy2: number,
  expectedLineCount: number,
): Promise<void> {
  const canvas = page.locator('.openseadragon-canvas').first()
  const box = (await canvas.boundingBox())!
  const cx = box.x + box.width / 2
  const cy = box.y + box.height / 2
  await page.mouse.move(cx + dx1, cy + dy1, { steps: 12 })
  await page.mouse.click(cx + dx1, cy + dy1)
  await page.mouse.move(cx + dx2, cy + dy2, { steps: 20 })
  await page.mouse.click(cx + dx2, cy + dy2)
  try {
    await expect(page.locator('[data-line-key]')).toHaveCount(expectedLineCount, { timeout: 4000 })
  } catch {
    // When an annotation was still selected, the first click was consumed by
    // deselecting it and the second click only STARTED the rectangle. One more
    // click (slightly offset, so the rectangle has area) finishes it.
    await page.mouse.move(cx + dx2 + 40, cy + dy2 + 25, { steps: 8 })
    await page.mouse.click(cx + dx2 + 40, cy + dy2 + 25)
    await expect(page.locator('[data-line-key]')).toHaveCount(expectedLineCount, { timeout: 10_000 })
  }
}

const lineKeys = (page: Page) =>
  page.locator('[data-line-key]').evaluateAll((els) =>
    els.map((el) => el.getAttribute('data-line-key')),
  )

test('add-zone demo: the new line is inserted after the selected line', async ({ page }) => {
  await page.goto('/ja/editor?sample=english&page=1')

  // The sample loads with 8 transcribed lines.
  await expect(page.locator('[data-line-key]')).toHaveCount(8)
  const originalKeys = await lineKeys(page)
  await scene(page, '領域を追加すると、選択中の行のすぐ後ろに翻刻行が入るようになりました', 2800)

  // --- Pick the insertion point ------------------------------------------
  await scene(page, 'まず、挿入位置にしたい行をクリックして選択', 1800)
  const anchor = page.locator('[data-line-key]').nth(2)
  const anchorBox = (await anchor.boundingBox())!
  await page.mouse.move(anchorBox.x + anchorBox.width / 2, anchorBox.y + anchorBox.height / 2, { steps: 16 })
  await anchor.click()
  await page.waitForTimeout(800)

  // --- Draw the first rectangle -------------------------------------------
  await scene(page, '「領域を追加」をオンにして、画像上で矩形を描く', 1800)
  await moveTo(page, '[data-testid="add-region-button"]')
  await page.getByTestId('add-region-button').click()
  await drawRectangle(page, -120, 90, 90, 130, 9)

  // The empty line linked to the new zone lands right AFTER the clicked line
  // (index 2), not at the end of the list.
  const afterFirst = await lineKeys(page)
  expect(afterFirst.slice(0, 3)).toEqual(originalKeys.slice(0, 3))
  const firstNewKey = afterFirst[3]!
  expect(originalKeys).not.toContain(firstNewKey)
  expect(afterFirst.slice(4)).toEqual(originalKeys.slice(3))
  await scene(page, '新しい空行が、選択した行のすぐ後ろに挿入された（以前は常に末尾）', 3000)

  // --- Draw a second rectangle: drawing order is preserved -----------------
  await scene(page, '続けて描くと、描いた順番どおりに行が並ぶ', 1800)
  await drawRectangle(page, -120, 150, 90, 190, 10)

  const afterSecond = await lineKeys(page)
  expect(afterSecond[3]).toBe(firstNewKey)
  const secondNewKey = afterSecond[4]!
  expect(originalKeys).not.toContain(secondNewKey)
  expect(afterSecond.slice(5)).toEqual(originalKeys.slice(3))
  await scene(page, '2つ目の行も1つ目のすぐ後ろに。あとはそのまま翻刻を入力するだけ', 3000)
  await clearCaption(page)
})

test('the region just drawn stays selected after drawing is stopped', async ({ page }) => {
  await page.goto('/ja/editor?sample=english&page=1')
  await expect(page.locator('[data-line-key]')).toHaveCount(8)
  const toggle = page.getByTestId('add-region-button')
  const range = page.getByTestId('ocr-scope-range')
  // The rectangles are up, so the annotator takes clicks.
  await expect(page.locator('.a9s-annotationlayer').first()).toBeAttached()

  await toggle.click()
  await drawRectangle(page, -120, 90, 90, 130, 9)
  await toggle.click()
  await page.getByTestId('left-tab-ocr').click()
  await expect(range).toBeChecked()

  // Drawing again starts from no selection, so the first click is a corner.
  await toggle.click()
  await expect(range).toBeDisabled()
})
