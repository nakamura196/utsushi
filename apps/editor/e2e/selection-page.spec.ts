import { test, expect } from '@playwright/test'
import { MockGitHub } from './support/mock-github'
import { OCR_REPO, ocrRepoFiles } from './support/stage5-fixtures'

// A region selected on one page must not be deleted from another one, where nobody sees it go.
test('Delete after turning the page leaves the region selected before', async ({ page }) => {
  await new MockGitHub([{ ...OCR_REPO, files: ocrRepoFiles() }]).install(page)
  await page.goto(`/ja/editor?gh_owner=${OCR_REPO.owner}&gh_repo=${OCR_REPO.repo}&gh_path=docs%2F001-01.xml&page=1`)
  const line = page.locator('[data-line-key]').first()
  const remove = page.getByTestId('delete-region-button')
  const save = page.getByTestId('save-button')
  await line.click()
  await expect(remove).toBeEnabled()

  await page.getByTestId('next-page-button').click()
  await expect(line).toContainText('第2頁')
  await expect(remove).toBeDisabled()
  await page.keyboard.press('Delete')
  await page.getByTestId('prev-page-button').click()
  await expect(line).toContainText('第1頁')
  await expect(line).toContainText('#1')
  await expect(save).not.toHaveAccessibleName(/未保存/)

  // On the page itself it still works.
  await line.click()
  await expect(remove).toBeEnabled()
  await remove.click()
  await expect(save).toHaveAccessibleName(/未保存 1/)
})
