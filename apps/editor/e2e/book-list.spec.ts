import { test, expect, type Page } from '@playwright/test'
import { MockGitHub } from './support/mock-github'
import { OCR_REPO, ocrRepoFiles } from './support/stage5-fixtures'

async function start(page: Page) {
  await page.setViewportSize({ width: 1400, height: 850 })
  const github = new MockGitHub([{ ...OCR_REPO, files: ocrRepoFiles() }])
  await github.install(page)
  await page.goto(`/ja/books?owner=${OCR_REPO.owner}&repo=${OCR_REPO.repo}`)
  const row = (n: string) => page.getByTestId('file-books-table').getByRole('row').filter({ hasText: n })
  await expect(row('003-01')).toBeVisible()
  return { github, row }
}

test('the status of a book is changed in the list, and its history read there', async ({ page }) => {
  const { github, row } = await start(page)
  const before = github.read(OCR_REPO.owner, OCR_REPO.repo, 'docs/003-01.xml')!
  await row('003-01').getByTestId('file-books-status-select').selectOption('in-progress')
  await expect(page.getByTestId('file-books-assign-note')).toHaveText('003-01 の状態を「作業中」にしました')
  await expect(row('003-01').getByTestId('file-books-status').locator('[data-page-status]')).toHaveAttribute('data-page-status', 'in-progress')
  expect(github.commits.map((c) => c.paths.sort())).toEqual([['books-index.json', 'docs/003-01.xml']])
  const after = github.read(OCR_REPO.owner, OCR_REPO.repo, 'docs/003-01.xml')!
  const body = (s: string) => s.slice(s.indexOf('</teiHeader>'))
  expect(body(after)).toBe(body(before))
  expect(after).toContain('status="in-progress"')

  await row('003-01').getByTestId('status-history-button').click()
  const items = page.getByTestId('status-history-item')
  await expect(items.first()).toContainText('作業中')
  await expect(items.first()).toContainText('tester')
  expect(await items.count()).toBeGreaterThan(1)
  await page.keyboard.press('Escape')
  await expect(items).toHaveCount(0)
})

test('a book whose pages differ keeps them: its status is not changed from the list', async ({ page }) => {
  const { row } = await start(page)
  await expect(row('001-01').getByTestId('file-books-status-counts')).toBeVisible()
  await expect(row('001-01').getByTestId('file-books-status-select')).toHaveCount(0)
})

test('all ticks are cleared, also those of books the filter hides', async ({ page }) => {
  const { row } = await start(page)
  const clear = page.getByTestId('file-books-clear')
  await expect(clear).toBeDisabled()
  await row('001-01').getByTestId('file-books-select').check()
  await row('003-01').getByTestId('file-books-select').check()
  await page.getByPlaceholder('函冊の番号・題名').fill('003')
  await clear.click()
  await page.getByPlaceholder('函冊の番号・題名').fill('')
  await expect(page.getByTestId('file-books-select').first()).not.toBeChecked()
  await expect(page.getByTestId('file-books-selected-count')).toHaveText('0 冊を選択中')
})

test('the status of several books is changed in one go; one whose pages differ is left', async ({ page }) => {
  const { github, row } = await start(page)
  const before = github.read(OCR_REPO.owner, OCR_REPO.repo, 'docs/001-01.xml')
  const bar = page.getByTestId('file-books-bulk-status')
  const apply = bar.getByRole('button')
  for (const n of ['001-01', '002-01', '003-01']) await row(n).getByTestId('file-books-select').check()
  await expect(apply).toBeDisabled() // no status chosen yet
  await bar.getByLabel('選んだ本の状態').selectOption({ label: '作業中' })
  const asked: string[] = []
  page.once('dialog', (d) => {
    asked.push(d.message())
    void d.dismiss()
  })
  await apply.click()
  expect(asked).toEqual(['選んだ 3 冊の状態を「作業中」に変えますか？'])
  expect(github.commits).toEqual([])

  page.once('dialog', (d) => void d.accept())
  await apply.click()
  await expect(page.getByTestId('file-books-assign-note')).toHaveText(/^2 冊の状態を「作業中」にしました。 ページごとに状態が違う 1 冊は、変えていません。/)
  expect(github.commits.map((c) => c.paths.sort())).toEqual([['books-index.json', 'docs/002-01.xml', 'docs/003-01.xml']])
  expect(github.read(OCR_REPO.owner, OCR_REPO.repo, 'docs/001-01.xml')).toBe(before)
  for (const n of ['002-01', '003-01']) {
    expect(github.read(OCR_REPO.owner, OCR_REPO.repo, `docs/${n}.xml`)).toContain('status="in-progress"')
    await expect(row(n).getByTestId('file-books-status').locator('[data-page-status]')).toHaveAttribute('data-page-status', 'in-progress')
  }
  await expect(row('001-01').getByTestId('file-books-status-counts')).toBeVisible()
  await expect(page.getByTestId('file-books-selected-count')).toHaveText('0 冊を選択中')
})
