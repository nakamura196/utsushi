import { test, expect } from '@playwright/test'
import { MockGitHub } from './support/mock-github'
import { OCR_REPO, ocrRepoFiles } from './support/stage5-fixtures'

// A downloaded XML has the date and time in its name; put back, it is still the same book.
test('an XML downloaded from the list goes back into the same book without a question; another book asks', async ({ page }) => {
  const { owner, repo } = OCR_REPO
  const github = new MockGitHub([{ ...OCR_REPO, files: ocrRepoFiles() }])
  await github.install(page)
  await page.goto(`/ja/books?owner=${owner}&repo=${repo}`)
  await page.getByTestId('file-books-table').getByRole('row').filter({ hasText: '001-01' }).getByTestId('file-books-select').check()
  const saved = page.waitForEvent('download')
  await page.getByRole('button', { name: /XML をダウンロード/ }).click()
  const name = (await saved).suggestedFilename()
  expect(name).toMatch(/^001-01_\d{8}_\d{6}\.xml$/)

  const asked: string[] = []
  page.on('dialog', (d) => {
    asked.push(d.message())
    void d.dismiss()
  })
  await page.goto(`/ja/editor?gh_owner=${owner}&gh_repo=${repo}&gh_path=docs%2F001-01.xml`)
  await expect(page.locator('[data-line-key]').first()).toContainText('第1頁')
  await page.getByTestId('left-tab-file').click()
  const put = (fileName: string) =>
    page.getByTestId('replace-file-input').setInputFiles({ name: fileName, mimeType: 'text/xml', buffer: Buffer.from(github.read(owner, repo, 'docs/001-01.xml')!.replace('第1頁', '第一頁')) })
  await put(name.replace('001-01', '002-01'))
  await expect.poll(() => asked.length).toBe(1)
  expect(asked[0]).toContain('開いているのは 001-01.xml ですが、選んだファイルは 002-01_')
  await put(name)
  await page.getByTestId('left-tab-text').click()
  await expect(page.locator('[data-line-key]').first()).toContainText('第一頁')
  expect(asked).toHaveLength(1)
  // It is saved to the book that is open.
  await page.getByTestId('save-button').click()
  await expect.poll(() => github.read(owner, repo, 'docs/001-01.xml')).toContain('第一頁')
})
