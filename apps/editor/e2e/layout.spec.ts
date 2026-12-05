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

  // Page-level OCR controls live in the text-panel header now.
  await expect(textPanel.getByTestId('page-ocr-button')).toBeVisible()
  await expect(textPanel.getByTestId('ocr-engine-button')).toBeVisible()

  // Per-line OCR button shows on lines linked to a zone.
  await expect(page.getByTestId('line-ocr-button').first()).toBeVisible()

  // The drawing toggle lives by the image; "ページOCR" is NOT duplicated there.
  await expect(page.getByRole('button', { name: /\+ 領域を追加|描画を停止/ })).toBeVisible()

  await page.screenshot({ path: 'e2e/.artifacts/layout-2col.png' })
})

test('English sample: escaped characters show as < and >, not &lt;', async ({ page }) => {
  await page.goto('/en/editor?sample=english&page=1')
  const panel = page.getByTestId('text-panel')
  await expect(panel.getByText('with one <surface> per page image')).toBeVisible()
  await expect(panel.getByText('&lt;', { exact: false })).toHaveCount(0)
  await panel.screenshot({ path: 'e2e/.artifacts/sample-english-entities.png' })
})
