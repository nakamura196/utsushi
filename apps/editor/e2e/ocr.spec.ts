import { test, expect } from '@playwright/test'
import { installOverlay, scene, clearCaption, moveTo } from './recorder'

// Demo + behavioural verification of client-side OCR, recorded to video.
// Uses the bundled "English Sample" (an OCR facsimile with empty lines) and the
// real Tesseract engine, so the recording shows genuine recognition and the
// assertions verify the real end-to-end behaviour.

test.beforeEach(async ({ page }) => {
  await installOverlay(page)
  // Default both OCR flows to Tesseract (reliable on the Latin-script sample).
  await page.addInitScript(() => {
    try {
      window.localStorage.setItem('ocr.engineId', 'tesseract')
      // Suppress the first-run intro banner so it doesn't cover the UI.
      window.localStorage.setItem('tei-editor-intro-dismissed', '1')
    } catch {
      /* ignore */
    }
  })
})

test('OCR demo: fill a zone, then OCR the whole page', async ({ page }) => {
  await page.goto('/ja/editor?sample=english&page=1')

  // The sample loads with 8 zones, each linked to an (empty) line. In the
  // 2-column layout zones are folded into the text column, so we count lines.
  await expect(page.locator('[data-line-key]')).toHaveCount(8)
  await scene(page, 'OCR サンプルを開く（領域はあるが翻刻は空）', 2200)

  // Dismiss the intro banner if it is still shown.
  const dismiss = page.getByRole('button', { name: /閉じる|dismiss|×/i }).first()
  if (await dismiss.isVisible().catch(() => false)) {
    await dismiss.click().catch(() => {})
  }

  // --- Per-zone OCR -------------------------------------------------------
  const textPanel = page.getByTestId('text-panel')
  const before = (await textPanel.innerText()).replace(/\s+/g, '')

  await scene(page, '1つの領域に OCR をかけて、対応する行に流し込む', 2200)
  await moveTo(page, '[data-testid="line-ocr-button"]')
  await page.getByTestId('line-ocr-button').first().click()

  // Wait until the corresponding line is filled (text panel gains content).
  await expect
    .poll(async () => (await textPanel.innerText()).replace(/\s+/g, '').length, {
      timeout: 90_000,
    })
    .toBeGreaterThan(before.length)
  await scene(page, '選択した領域のテキストが埋まった', 2600)

  // --- Full-page OCR ------------------------------------------------------
  await clearCaption(page)
  await scene(page, 'ページ全体に OCR をかける', 2000)
  await moveTo(page, '[data-testid="page-ocr-button"]')
  await page.getByTestId('page-ocr-button').click()

  // Modal: engine is Tesseract; run, then apply.
  await expect(page.locator('#ocr-engine')).toBeVisible()
  await page.locator('#ocr-engine').selectOption('tesseract').catch(() => {})
  await scene(page, 'エンジンを選んで実行', 1800)
  await page.getByTestId('ocr-run-button').click()

  const applyButton = page.getByTestId('ocr-apply-button')
  await expect(applyButton).toBeEnabled({ timeout: 120_000 })
  await scene(page, '検出結果を領域として反映', 2000)
  await moveTo(page, '[data-testid="ocr-apply-button"]')
  await applyButton.click()

  // Applying full-page OCR creates additional zone+line pairs beyond the
  // original 8 (zones are folded into the text column, so count lines).
  await expect
    .poll(async () => page.locator('[data-line-key]').count(), { timeout: 30_000 })
    .toBeGreaterThan(8)
  await scene(page, 'ページ全体から領域と行が生成された', 3000)
  await clearCaption(page)
})
