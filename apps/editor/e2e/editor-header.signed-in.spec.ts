import { test, expect, type Page } from '@playwright/test'
import { seal } from '../worker/src/seal'
import { SESSION_COOKIE } from '../worker/src/app'

// The controls of the OCR editor, opened from an OCR book list (docs/plans/ocr-books.md), against real GitHub.
// Read only: it opens one book and never chooses a status or saves. Not part of `pnpm e2e`.
// Run with `pnpm smoke:editor-header` (OCR_BOOKS_REPO=<owner>/<repo>, OCR_BOOKS_BRANCH, OCR_BOOKS_BOOK).
//
// Checks: save and "back to the book list" are always shown at the left edge; the book status, downloading,
// the settings and the account are in the panels. Screenshots go to e2e/.artifacts/editor-header-<width>.png.

const [OWNER, REPO] = (process.env.OCR_BOOKS_REPO ?? '').split('/')
const BRANCH = process.env.OCR_BOOKS_BRANCH ?? 'books-list'
const FILE = `docs/${process.env.OCR_BOOKS_BOOK ?? '001-01'}.xml`
const { SESSION_KEY, GH_TOKEN, GH_LOGIN } = process.env

test.skip(!SESSION_KEY || !GH_TOKEN || !OWNER || !REPO, 'needs SESSION_KEY, GH_TOKEN and OCR_BOOKS_REPO=<owner>/<repo> (pnpm smoke:editor-header)')
test.setTimeout(180_000)

test.beforeEach(async ({ context, baseURL }) => {
  const user = { login: GH_LOGIN ?? 'smoke', name: null, email: null, image: null }
  const value = await seal(SESSION_KEY!, SESSION_COOKIE, { token: GH_TOKEN!, user }, 600)
  await context.addCookies([
    { name: SESSION_COOKIE, value, url: new URL('/api', baseURL).href, httpOnly: true, secure: true, sameSite: 'Lax' },
  ])
  await context.addInitScript(() => {
    try {
      window.localStorage.setItem('tei-editor-intro-dismissed', '1')
    } catch {
      /* ignore */
    }
  })
})

async function openBook(page: Page) {
  await page.goto(`/ja/editor?${new URLSearchParams({ gh_owner: OWNER, gh_repo: REPO, gh_path: FILE, gh_branch: BRANCH })}`)
  await expect(page.getByTestId('text-panel')).toBeVisible({ timeout: 60_000 })
}

for (const [width, height] of [[1440, 900], [1100, 900], [390, 844]]) {
  test(`editor controls at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height })
    await openBook(page)
    // Always at hand, at the left edge.
    await expect(page.getByTestId('save-button')).toBeVisible({ timeout: 60_000 })
    await expect(page.getByRole('link', { name: '本の一覧' })).toBeVisible()

    await page.getByTestId('left-tab-status').click()
    await expect(page.getByTestId('status-panel').getByTestId('book-status')).toBeVisible()
    await page.getByTestId('left-tab-file').click()
    const file = page.getByTestId('file-panel')
    for (const id of ['download-xml', 'save-as']) await expect(file.getByTestId(id)).toBeVisible()
    await page.screenshot({ path: `e2e/.artifacts/editor-header-${width}.png` })

    await page.getByTestId('left-tab-account').click()
    await expect(page.getByRole('button', { name: 'サインアウト' })).toBeVisible()

    await page.getByTestId('left-tab-settings').click()
    await page.getByTestId('layout-stacked').click()
    await expect(page.getByTestId('layout-stacked')).toHaveAttribute('aria-pressed', 'true')
    // Language: English keeps the same file open.
    await page.getByRole('button', { name: 'English' }).click()
    await expect(page).toHaveURL(/\/en\/editor\?.*gh_path=/)
  })
}
