import { test, expect } from '@playwright/test'

// Regression for #236 ②: undo/redo of a zone deletion.
//
// The original implementation rebuilt the canvas after undo via
// loadZonesAsAnnotations(), whose clearAnnotations() makes Annotorious emit a
// `deleteAnnotation` event per rectangle. Those re-entered handleAnnotationDelete
// and mutated the very document being restored — so a single undo unlinked ALL
// zones ("ゾーンなし"), a second one deleted them, and redo never enabled
// (the re-entrant edits wiped the redo stack). This test deletes one zone, undoes,
// and asserts the page is fully restored and redo is available.

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    try {
      window.localStorage.setItem('tei-editor-intro-dismissed', '1')
    } catch {
      /* ignore */
    }
  })
})

test('undo restores a deleted zone without corrupting the rest (#236)', async ({ page }) => {
  await page.goto('/ja/editor?sample=english&page=1')

  const lines = page.locator('[data-line-key]')
  await expect(lines).toHaveCount(8)

  // Every line in the sample is linked to a zone, so nothing is "ゾーンなし" yet.
  const noZone = page.getByText('ゾーンなし', { exact: true })
  await expect(noZone).toHaveCount(0)

  const undoBtn = page.getByTestId('undo-button')
  const redoBtn = page.getByTestId('redo-button')
  await expect(undoBtn).toBeDisabled()
  await expect(redoBtn).toBeDisabled()

  // --- Delete one zone: select its line, then press Delete ----------------
  await lines.nth(2).click()
  await page.keyboard.press('Delete')

  // The line stays (now unlinked) but exactly ONE zone is gone — not all of them.
  await expect(lines).toHaveCount(8)
  await expect(noZone).toHaveCount(1)
  await expect(undoBtn).toBeEnabled()

  // --- Undo: the zone link must come back, and redo must become available --
  await undoBtn.click()

  await expect(lines).toHaveCount(8)
  // The bug turned every line into "ゾーンなし"; after the fix none are.
  await expect(noZone).toHaveCount(0)
  // The bug left redo permanently disabled (re-entrant edits cleared the stack).
  await expect(redoBtn).toBeEnabled()

  // --- Redo: deletion re-applied (one zone unlinked again) -----------------
  await redoBtn.click()
  await expect(noZone).toHaveCount(1)
  await expect(undoBtn).toBeEnabled()
})
