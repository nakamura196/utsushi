import { test, expect } from '@playwright/test'
import { MockGitHub } from './support/mock-github'
import { OCR_REPO, ocrRepoFiles } from './support/stage5-fixtures'

// The file of the address can be read twice while the session settles. The slower answer must not take the person
// back to page 1 after "Continue".
test('a second, slower read of the same book does not undo "Continue"', async ({ page }) => {
  await new MockGitHub([{ ...OCR_REPO, files: ocrRepoFiles() }]).install(page)
  const book = `/ja/editor?gh_owner=${OCR_REPO.owner}&gh_repo=${OCR_REPO.repo}&gh_path=docs%2F002-01.xml`
  const line = page.locator('[data-line-key]').first()
  await page.goto(`${book}&page=3`)
  await expect(line).toContainText('第3頁')
  await expect.poll(() => page.evaluate(() => localStorage.getItem('utsushi-bookmarks') ?? '')).toContain('"page":3')

  let reads = 0
  await page.route((url) => decodeURIComponent(url.pathname).endsWith('/contents/docs/002-01.xml'), async (route) => {
    if (++reads > 1) await new Promise((r) => setTimeout(r, 3000))
    await route.fallback()
  })
  await page.goto(book)
  await page.getByTestId('bookmark-continue').click()
  await expect(line).toContainText('第3頁')
  await page.waitForTimeout(4000)
  expect(reads).toBe(2) // else this test shows nothing
  await expect(line).toContainText('第3頁')
  await expect(page).toHaveURL(/page=3(&|$)/)
  await expect(page.getByTestId('bookmark-offer')).toHaveCount(0)
})
