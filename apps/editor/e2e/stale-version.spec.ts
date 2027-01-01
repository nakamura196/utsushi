import { test, expect, type Page } from '@playwright/test'
import { MockGitHub } from './support/mock-github'
import { OCR_REPO, ocrRepoFiles } from './support/stage5-fixtures'

// A page opened before a release asks for files that are gone: the message and the reload of lib/stale-version.ts.
const editor = (locale: string) =>
  `/${locale}/editor?gh_owner=${OCR_REPO.owner}&gh_repo=${OCR_REPO.repo}&gh_path=docs%2F001-01.xml&page=1`
const countLoads = (page: Page) => {
  let loads = 0
  page.on('request', (r) => {
    if (r.isNavigationRequest() && r.frame() === page.mainFrame()) loads++
  })
  return () => loads
}
// The documentation page is a file of its own, on the dev server and in the built app.
const DOCS_FILE = /\/(src\/pages\/Docs\.tsx|assets\/Docs-[^/]+\.js)/
// What Vite sends in the built app when a part of the page cannot be loaded.
const missPart = (page: Page) => page.evaluate(() => void window.dispatchEvent(new Event('vite:preloadError', { cancelable: true })))

test.beforeEach(async ({ page }) => {
  await new MockGitHub([{ ...OCR_REPO, files: ocrRepoFiles() }]).install(page)
})

test('a missing page is reloaded once, and opens when the new version has it', async ({ page }) => {
  const loads = countLoads(page)
  let missed = false
  await page.route(DOCS_FILE, (route) => {
    if (loads() > 1) return route.continue()
    missed = true
    return route.abort()
  })
  await page.goto('/ja/docs')
  await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible()
  await expect(page.getByText('画面を読み込めませんでした')).toHaveCount(0)
  expect([missed, loads()]).toEqual([true, 2])
})

for (const [locale, title, button] of [
  ['ja', '画面を読み込めませんでした', '再読み込み'],
  ['en', 'This page could not be loaded', 'Reload'],
] as const) {
  test(`a page that stays missing shows a message (${locale})`, async ({ page }) => {
    await page.route(DOCS_FILE, (route) => route.abort())
    const loads = countLoads(page)
    await page.goto(`/${locale}/docs`)
    await expect(page.getByRole('heading', { name: title })).toBeVisible()
    await expect(page.getByTestId('missing-file-notice')).toHaveCount(0)
    await page.waitForTimeout(1000)
    expect(loads()).toBe(2)
    await page.unroute(DOCS_FILE)
    await page.getByRole('button', { name: button }).click()
    await expect(page.getByRole('heading', { name: title })).toHaveCount(0)
  })
}

test('with unsaved changes nothing is reloaded; saved work is', async ({ page }) => {
  const loads = countLoads(page)
  await page.goto(editor('ja'))
  const lines = page.locator('[data-line-key]')
  await expect(lines.first()).toBeVisible()
  const before = await lines.count()
  await page.getByRole('button', { name: '行を挿入' }).last().click()
  await expect(lines).toHaveCount(before + 1)

  await missPart(page)
  const notice = page.getByTestId('missing-file-notice')
  await expect(notice).toContainText('保存してから')
  await page.waitForTimeout(1000)
  expect(loads()).toBe(1)
  await expect(lines).toHaveCount(before + 1)
  // The button asks first, as closing the tab does.
  const asked = page.waitForEvent('dialog').then(async (d) => {
    await d.dismiss()
    return d.type()
  })
  await notice.getByRole('button', { name: '再読み込み' }).click()
  expect(await asked).toBe('beforeunload')
  expect(loads()).toBe(1)
  await expect(lines).toHaveCount(before + 1)
  await notice.getByRole('button', { name: '閉じる' }).click()
  await expect(notice).toHaveCount(0)

  // Nothing to lose any more.
  await page.getByRole('button', { name: '元に戻す' }).click()
  await expect(lines).toHaveCount(before)
  await missPart(page)
  await expect.poll(loads).toBe(2)
  await expect(lines).toHaveCount(before)
})
