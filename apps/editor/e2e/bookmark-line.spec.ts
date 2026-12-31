import { test, expect } from '@playwright/test'
import { MockGitHub } from './support/mock-github'
import { OCR_REPO, ocrRepoFiles } from './support/stage5-fixtures'

// "Continue" goes to the page and the line where the person stopped; turning the page must not drop that line.
test('Continuing from the bookmark selects the line again', async ({ page }) => {
  await new MockGitHub([{ ...OCR_REPO, files: ocrRepoFiles() }]).install(page)
  const book = `/ja/editor?gh_owner=${OCR_REPO.owner}&gh_repo=${OCR_REPO.repo}&gh_path=docs%2F001-01.xml`
  const line = page.locator('[data-line-key]').first()
  const remove = page.getByTestId('delete-region-button')
  await page.goto(`${book}&page=2`)
  await expect(line).toContainText('第2頁')
  await line.click()
  await expect(remove).toBeEnabled()
  const saved = () => page.evaluate(() => Object.values(JSON.parse(localStorage.getItem('utsushi-bookmarks') ?? '{}')) as { page: number; line?: string }[])
  await expect.poll(async () => (await saved())[0]?.line).toBeTruthy()
  const stopped = (await saved())[0]

  await page.goto(book)
  await page.getByTestId('bookmark-continue').click()
  await expect(line).toContainText('第2頁')
  await page.waitForTimeout(500)
  const now = (await saved())[0]
  expect({ page: now.page, line: now.line }).toEqual({ page: stopped.page, line: stopped.line })
})
