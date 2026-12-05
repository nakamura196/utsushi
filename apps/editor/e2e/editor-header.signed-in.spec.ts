import { test, expect, type Page } from '@playwright/test'
import { seal } from '../worker/src/seal'
import { SESSION_COOKIE } from '../worker/src/app'

// The OCR editor's header, opened from an OCR book list (docs/plans/ocr-books.md), against real GitHub.
// Read only: it opens one book and never chooses a status or saves. Not part of `pnpm e2e`.
// Run with `pnpm smoke:editor-header` (OCR_BOOKS_REPO=<owner>/<repo>, OCR_BOOKS_BRANCH, OCR_BOOKS_BOOK).
//
// Checks: the header shows only the title and file, "back to the book list", the book status, save and sign-in;
// everything else (load / download XML, layout, theme, language, help) is under "More".
// Screenshots go to e2e/.artifacts/editor-header-<width>.png.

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

const shot = (page: Page, name: string) =>
  page.locator('header').first().screenshot({ path: `e2e/.artifacts/editor-header-${name}.png` })

for (const width of [1440, 1100]) {
  test(`header at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 })
    await openBook(page)
    await expect(page.getByTestId('book-status')).toBeVisible({ timeout: 60_000 })
    await shot(page, String(width))
    if (process.env.HEADER_BEFORE) return

    const header = page.locator('header').first()
    // Always shown: back to the list, status, save, More.
    await expect(header.getByRole('link', { name: '本の一覧' })).toBeVisible()
    await expect(header.getByRole('button', { name: '上書き保存' })).toBeVisible()
    // Moved into More.
    await expect(header.getByRole('button', { name: 'XMLを読み込む' })).toBeHidden()
    await expect(header.getByTestId('layout-side')).toBeHidden()
    await expect(header.getByRole('button', { name: '言語を切り替え' })).toBeHidden()

    await header.getByRole('button', { name: 'その他' }).click()
    const menu = page.getByRole('menu')
    for (const name of ['XMLを読み込む', '名前を付けて保存…', 'XMLをダウンロード', '使い方']) {
      await expect(menu.getByRole('menuitem', { name })).toBeVisible()
    }
    await expect(menu.getByTestId('layout-side')).toBeVisible()
    await expect(menu.getByRole('menuitemradio', { name: 'English' })).toBeVisible()
    await page.screenshot({ path: `e2e/.artifacts/editor-header-${width}-menu.png`, clip: { x: 0, y: 0, width, height: 560 } })

    // A layout choice applies and the menu stays usable; Escape closes it.
    await menu.getByTestId('layout-stacked').click()
    await expect(menu.getByTestId('layout-stacked')).toHaveAttribute('aria-pressed', 'true')
    await page.keyboard.press('Escape')
    await expect(page.getByRole('menu')).toBeHidden()

    // Language: English keeps the same file open.
    await header.getByRole('button', { name: 'その他' }).click()
    await page.getByRole('menuitemradio', { name: 'English' }).click()
    await expect(page).toHaveURL(/\/en\/editor\?.*gh_path=/)
  })
}

test('header on a phone', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await openBook(page)
  await shot(page, '390')
  if (process.env.HEADER_BEFORE) return
  // The book controls move into More on a phone.
  await expect(page.getByTestId('book-status')).toBeHidden()
  await page.getByRole('button', { name: 'その他' }).click()
  await expect(page.getByRole('menu').getByTestId('book-status')).toBeVisible()
  await page.screenshot({ path: 'e2e/.artifacts/editor-header-390-menu.png' })
})
