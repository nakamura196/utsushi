import { test, expect } from '@playwright/test'

// Verifies the 2-column layout (zone column folded into the text column).
// Unlike ocr.spec.ts this does NOT run an OCR engine, so it's fast and not
// network-dependent — a reliable structural + visual check.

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

test('2-column layout: zone column removed, controls relocated', async ({ page }) => {
  await page.goto('/ja/editor?sample=english&page=1')

  const textPanel = page.getByTestId('text-panel')
  await expect(textPanel).toBeVisible()

  // Zones are folded into the text column: 8 lines, no separate zone list.
  await expect(page.locator('[data-line-key]')).toHaveCount(8)

  // No header bar: everything that is not always needed is a panel chosen at the left edge.
  await expect(page.locator('header')).toHaveCount(0)
  for (const id of ['text', 'ocr', 'file', 'settings', 'account']) {
    await expect(page.getByTestId(`left-tab-${id}`)).toBeVisible()
  }
  await page.getByTestId('left-tab-ocr').click()
  await expect(page.getByTestId('ocr-panel').getByTestId('ocr-engine')).toBeVisible()
  await page.getByTestId('left-tab-text').click()

  // Per-line OCR button shows on lines linked to a zone.
  await expect(page.getByTestId('line-ocr-button').first()).toBeVisible()

  // The drawing toggle lives by the image; "ページOCR" is NOT duplicated there.
  await expect(page.getByRole('button', { name: /^領域追加$|描画を停止/ })).toBeVisible()
  // The short name at any width; the full one is the tooltip.
  await expect(page.getByTestId('delete-region-button')).toHaveText('領域削除')
  await expect(page.getByTestId('delete-region-button')).toHaveAttribute('title', '選択した領域を削除')

  await page.screenshot({ path: 'e2e/.artifacts/layout-2col.png' })
})

test('settings apply to the text; the file panel downloads and opens', async ({ page }) => {
  await page.goto('/ja/editor?sample=english&page=1')
  const line = page.locator('[data-line-key]').first()
  await expect(line).toBeVisible()
  const size = () => line.locator('p').first().evaluate((e) => parseFloat(getComputedStyle(e).fontSize))
  const before = await size()
  await page.getByTestId('left-tab-settings').click()
  await page.getByRole('button', { name: '特大', exact: true }).click()
  await page.getByTestId('left-tab-text').click()
  expect(await size()).toBeGreaterThan(before)

  // An edit is marked on the save button until the document is saved or downloaded.
  const save = page.getByTestId('save-button')
  await expect(save).not.toContainText('未保存')
  await line.locator('p').first().dblclick()
  await line.locator('textarea').fill('edited')
  await line.locator('textarea').press('Enter')
  await expect(save).toContainText('未保存')
  // The way home is next to Save: with edits it asks first.
  page.once('dialog', (d) => d.dismiss())
  await page.getByRole('link', { name: 'Utsushi' }).click()
  await expect(save).toContainText('未保存')
  // Another language keeps the document and its edits.
  await page.getByTestId('left-tab-settings').click()
  await page.getByRole('button', { name: 'English' }).click()
  await expect(page).toHaveURL(/\/en\/editor/)
  await expect(save).toContainText('Unsaved')
  await page.getByRole('button', { name: '日本語' }).click()
  await expect(save).toContainText('未保存')
  await page.getByTestId('left-tab-file').click()
  const download = page.waitForEvent('download')
  await page.getByTestId('download-xml').click()
  await download
  await expect(save).not.toContainText('未保存')

  // Nothing is left to lose, so the next document opens without a question.
  await page.getByTestId('file-panel').getByRole('button', { name: /日本語サンプル/ }).click()
  await expect(page.getByTestId('left-tab-text')).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByText('sample-tei.xml')).toBeVisible()
})

test('without a document the file panel is open', async ({ page }) => {
  await page.goto('/ja/editor')
  await expect(page.getByTestId('file-panel')).toBeVisible()
  await expect(page.getByTestId('save-button')).toHaveCount(0)
})
