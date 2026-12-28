import { test, expect } from '@playwright/test'
import { seal } from '../worker/src/seal'
import { SESSION_COOKIE } from '../worker/src/app'

// Book list of an OCR repository where one TEI file is one book (docs/plans/ocr-books.md, Stage 1),
// against real GitHub. Read only: it opens the list and one book, and writes nothing.
// Not part of `pnpm e2e`. Run with `pnpm smoke:ocr-books`, which starts the API Worker like `pnpm smoke:browser`.
//
// OCR_BOOKS_REPO / OCR_BOOKS_BRANCH: a branch with `.tei-editor.json` ("books": file-per-book) and its index.
// Screenshots go to e2e/.report/ocr-books-*.png.

const [OWNER, REPO] = (process.env.OCR_BOOKS_REPO ?? '').split('/')
const BRANCH = process.env.OCR_BOOKS_BRANCH ?? 'books-list'
const { SESSION_KEY, GH_TOKEN, GH_LOGIN } = process.env

test.skip(!SESSION_KEY || !GH_TOKEN || !OWNER || !REPO, 'needs SESSION_KEY, GH_TOKEN and OCR_BOOKS_REPO=<owner>/<repo> (pnpm smoke:ocr-books)')
test.setTimeout(120_000)

test.beforeEach(async ({ context, baseURL }) => {
  const user = { login: GH_LOGIN ?? 'smoke', name: null, email: null, image: null }
  const value = await seal(SESSION_KEY!, SESSION_COOKIE, { token: GH_TOKEN!, user }, 600)
  await context.addCookies([
    { name: SESSION_COOKIE, value, url: new URL('/api', baseURL).href, httpOnly: true, secure: true, sameSite: 'Lax' },
  ])
})

test('lists the books from the index and opens one in the OCR editor', async ({ page }) => {
  const writes: string[] = []
  page.on('request', (r) => {
    if (r.url().includes('/api/gh/') && r.method() !== 'GET') writes.push(`${r.method()} ${r.url()}`)
  })

  await page.goto(`/ja/books?${new URLSearchParams({ owner: OWNER, repo: REPO, branch: BRANCH })}`)
  const table = page.getByTestId('file-books-table')
  await expect(table).toBeVisible({ timeout: 60_000 })
  const rows = table.locator('tbody tr')
  const total = await rows.count()
  expect(total).toBeGreaterThan(0)
  await expect(page.getByTestId('file-books-progress')).toBeVisible()
  await page.screenshot({ path: 'e2e/.report/ocr-books-list.png' })

  // Books get statuses as people work, so only check that the filter narrows the list.
  await page.locator('[data-filter="unset"]').click()
  expect(await rows.count()).toBeLessThanOrEqual(total)
  await page.locator('[data-filter="all"]').click()
  await page.getByRole('searchbox').fill('001-01')
  await expect(rows.first()).toContainText('001-01')
  await page.screenshot({ path: 'e2e/.report/ocr-books-search.png' })

  await rows.first().getByTestId('file-books-name').click()
  await expect(page).toHaveURL(/\/editor\?.*gh_path=docs%2F001-01\.xml/)
  expect(new URL(page.url()).searchParams.get('gh_branch')).toBe(BRANCH)
  await page.waitForTimeout(5_000)
  await page.screenshot({ path: 'e2e/.report/ocr-books-editor.png' })

  expect(writes).toEqual([])
})
