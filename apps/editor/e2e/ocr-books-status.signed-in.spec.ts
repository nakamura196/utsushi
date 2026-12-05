import { test, expect } from '@playwright/test'
import { seal } from '../worker/src/seal'
import { SESSION_COOKIE } from '../worker/src/app'

// Book status in the OCR editor (docs/plans/ocr-books.md, Stage 2), against real GitHub.
// It writes, so it works on a throwaway branch copied from OCR_BOOKS_BRANCH and deletes it at the end;
// the branch people look at is never written. Not part of `pnpm e2e`. Run with `pnpm smoke:ocr-books-status`.
//
// Checks: choosing a status makes one commit that changes the revisionDesc start tag and adds one status record
// (who and when, docs/plans/workflow-status.md (b): one more record per change, earlier ones kept) in the book file, and one line of the index; a later text save keeps
// both; the book list shows the status and who changed it.

const [OWNER, REPO] = (process.env.OCR_BOOKS_REPO ?? '').split('/')
const SOURCE_BRANCH = process.env.OCR_BOOKS_BRANCH ?? 'books-list'
const BOOK = process.env.OCR_BOOKS_BOOK ?? '001-01'
const FILE = `docs/${BOOK}.xml`
const BRANCH = `books-status-smoke-${Date.now()}`
const { SESSION_KEY, GH_TOKEN, GH_LOGIN } = process.env

test.skip(!SESSION_KEY || !GH_TOKEN || !OWNER || !REPO, 'needs SESSION_KEY, GH_TOKEN and OCR_BOOKS_REPO=<owner>/<repo> (pnpm smoke:ocr-books-status)')
test.setTimeout(180_000)

async function gh(path: string, init: RequestInit = {}) {
  const res = await fetch(`https://api.github.com/repos/${OWNER}/${REPO}${path}`, {
    ...init,
    headers: { authorization: `Bearer ${GH_TOKEN}`, accept: 'application/vnd.github+json', ...init.headers },
  })
  if (!res.ok) throw new Error(`${init.method ?? 'GET'} ${path}: ${res.status} ${await res.text()}`)
  return res.status === 204 ? null : res.json()
}
const rawFile = async (path: string) => {
  const res = await fetch(`https://api.github.com/repos/${OWNER}/${REPO}/contents/${path}?ref=${BRANCH}`, {
    headers: { authorization: `Bearer ${GH_TOKEN}`, accept: 'application/vnd.github.raw' },
  })
  return res.text()
}

test.beforeAll(async () => {
  const ref = await gh(`/git/ref/heads/${SOURCE_BRANCH}`)
  await gh('/git/refs', { method: 'POST', body: JSON.stringify({ ref: `refs/heads/${BRANCH}`, sha: ref.object.sha }) })
})

test.afterAll(async () => {
  await gh(`/git/refs/heads/${BRANCH}`, { method: 'DELETE' }).catch((e) => console.error(e))
})

test.beforeEach(async ({ context, baseURL }) => {
  const user = { login: GH_LOGIN ?? 'smoke', name: null, email: null, image: null }
  const value = await seal(SESSION_KEY!, SESSION_COOKIE, { token: GH_TOKEN!, user }, 600)
  await context.addCookies([
    { name: SESSION_COOKIE, value, url: new URL('/api', baseURL).href, httpOnly: true, secure: true, sameSite: 'Lax' },
  ])
})

test('sets the book status in one small commit, keeps it through a text save, and lists it', async ({ page }) => {
  await page.goto(`/ja/editor?${new URLSearchParams({ gh_owner: OWNER, gh_repo: REPO, gh_path: FILE, gh_branch: BRANCH })}`)
  const select = page.getByTestId('book-status').locator('select')
  await expect(select).toBeVisible({ timeout: 60_000 })
  await expect(select).toHaveValue('unset')

  const base = (await gh(`/git/ref/heads/${BRANCH}`)).object.sha
  // The source file may already have records; each change adds exactly one.
  const records = (text: string) => text.match(/type="status"/g)?.length ?? 0
  const recordsBefore = records(await rawFile(FILE))
  // A version 1 index is rewritten as version 2 on its first write: one more changed line.
  const indexV1 = JSON.parse(await rawFile('books-index.json')).version === 1
  await select.selectOption('in-progress')
  await expect(page.getByText('本の状態を GitHub に保存しました')).toBeVisible({ timeout: 30_000 })
  await page.screenshot({ path: 'e2e/.report/ocr-books-status-editor.png' })

  const cmp = await gh(`/compare/${base}...${BRANCH}`)
  expect(cmp.total_commits).toBe(1)
  expect(cmp.commits[0].commit.message).toBe(`Set status of ${FILE} to in-progress`)
  const changes = Object.fromEntries(cmp.files.map((f: { filename: string; additions: number; deletions: number }) => [f.filename, [f.additions, f.deletions]]))
  expect(changes).toEqual({ [FILE]: [2, 1], 'books-index.json': indexV1 ? [2, 2] : [1, 1] })
  const login = GH_LOGIN ?? 'smoke'
  const record = new RegExp(`<change type="status" status="in-progress" when="[0-9T:-]+Z" who="https://github.com/${login}"/>`)
  const afterChange = await rawFile(FILE)
  expect(afterChange).toMatch(record)
  expect(records(afterChange)).toBe(recordsBefore + 1)
  await expect(page.getByTestId('book-status').getByTestId('status-change')).toContainText(login)

  // A text save afterwards writes the whole file again; the status must survive it.
  await page.getByRole('button', { name: '上書き保存' }).first().click()
  await expect(page.getByText('GitHubに正常に保存されました！')).toBeVisible({ timeout: 30_000 })
  const afterText = await rawFile(FILE)
  expect(afterText).toMatch(/<revisionDesc[^>]*status="in-progress"/)
  expect(afterText).toMatch(record)
  expect(records(afterText)).toBe(recordsBefore + 1)

  // A second change adds a second record in front; the first stays, and the history pop-up lists both.
  await select.selectOption('done')
  await expect.poll(async () => records(await rawFile(FILE)), { timeout: 30_000 }).toBe(recordsBefore + 2)
  const twice = await rawFile(FILE)
  expect(twice.indexOf('status="done" when')).toBeLessThan(twice.indexOf('status="in-progress" when'))
  await page.getByTestId('status-history-button').click()
  await expect(page.getByTestId('status-history-list').locator('li')).toHaveCount(recordsBefore + 2)
  await page.keyboard.press('Escape')
  // A text save after two changes keeps both.
  await page.getByRole('button', { name: '上書き保存' }).first().click()
  await expect(page.getByText('GitHubに正常に保存されました！').last()).toBeVisible({ timeout: 30_000 })
  expect(records(await rawFile(FILE))).toBe(recordsBefore + 2)
  expect(await rawFile(FILE)).toMatch(/<revisionDesc[^>]*status="done"/)

  await page.goto(`/ja/books?${new URLSearchParams({ owner: OWNER, repo: REPO, branch: BRANCH })}`)
  await expect(page.getByTestId('file-books-table')).toBeVisible({ timeout: 60_000 })
  await page.locator('[data-filter="done"]').click()
  const rows = page.getByTestId('file-books-table').locator('tbody tr')
  // Other books on the source branch may be done already; look at this book's row.
  const row = rows.filter({ hasText: BOOK })
  await expect(row).toHaveCount(1)
  await expect(row.getByTestId('status-change')).toContainText(login)
  // Sorted by the latest status change, the book comes first even without the filter.
  await page.locator('[data-filter="all"]').click()
  await page.getByTestId('file-books-sort').selectOption('changed')
  await expect(rows.first()).toContainText(BOOK)
  await page.screenshot({ path: 'e2e/.report/ocr-books-status-list.png' })
})
