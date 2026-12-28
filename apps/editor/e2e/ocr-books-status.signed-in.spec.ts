import { test, expect } from '@playwright/test'
import { seal } from '../worker/src/seal'
import { SESSION_COOKIE } from '../worker/src/app'

// Book status in the OCR editor (docs/plans/ocr-books.md, Stage 2), against real GitHub.
// It writes, so it works on a throwaway branch copied from OCR_BOOKS_BRANCH and deletes it at the end;
// the branch people look at is never written. Not part of `pnpm e2e`. Run with `pnpm smoke:ocr-books-status`.
//
// Checks: choosing a status makes one commit that changes the revisionDesc start tag and adds one status change
// (who and when, docs/plans/status-by.md) to the book file, and one line of the index; a second change adds a
// second line and keeps the first (history, docs/plans/workflow-status.md (b)); a later text save keeps
// all of it; the book list shows the status and who changed it.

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
  await page.getByTestId('left-tab-status').click({ timeout: 60_000 })
  const select = page.getByTestId('book-status').locator('select')
  await expect(select).toBeVisible({ timeout: 60_000 })
  await expect(select).toHaveValue('unset')

  const base = (await gh(`/git/ref/heads/${BRANCH}`)).object.sha
  await select.selectOption('in-progress')
  await expect(page.getByText('本の状態を GitHub に保存しました')).toBeVisible({ timeout: 30_000 })
  await page.screenshot({ path: 'e2e/.report/ocr-books-status-editor.png' })

  const cmp = await gh(`/compare/${base}...${BRANCH}`)
  expect(cmp.total_commits).toBe(1)
  expect(cmp.commits[0].commit.message).toBe(`Set status of ${FILE} to in-progress`)
  const changes = Object.fromEntries(cmp.files.map((f: { filename: string; additions: number; deletions: number }) => [f.filename, [f.additions, f.deletions]]))
  // The index changes the book's line, and also its "version" line the first time a version 1 index is written as version 2.
  const indexPatch = (cmp.files as { filename: string; patch?: string }[]).find((f) => f.filename === 'books-index.json')?.patch ?? ''
  const indexLines = indexPatch.split('\n').filter((l) => /^[-+](?![-+])/.test(l))
  expect(indexLines.every((l) => l.includes(`"${BOOK}"`) || /"version":/.test(l))).toBe(true)
  expect(changes[FILE]).toEqual([2, 1])
  expect(Object.keys(changes).sort()).toEqual(['books-index.json', FILE].sort())
  const login = GH_LOGIN ?? 'smoke'
  const record = new RegExp(`<change type="status" status="in-progress" when="[0-9T:-]+Z" who="https://github.com/${login}"/>`)
  expect(await rawFile(FILE)).toMatch(record)
  await expect(page.getByTestId('book-status').getByTestId('status-change')).toContainText(login)

  // A second change adds a second line: the first stays (docs/plans/workflow-status.md (b)).
  const mid = (await gh(`/git/ref/heads/${BRANCH}`)).object.sha
  await select.selectOption('done')
  await expect(page.getByTestId('book-status').locator('select')).toHaveValue('done', { timeout: 30_000 })
  await expect.poll(async () => (await rawFile(FILE)).match(/type="status"/g)?.length ?? 0, { timeout: 30_000 }).toBe(2)
  const second = await gh(`/compare/${mid}...${BRANCH}`)
  expect(second.total_commits).toBe(1)
  expect(Object.fromEntries(second.files.map((f: { filename: string; additions: number; deletions: number }) => [f.filename, [f.additions, f.deletions]]))).toEqual({
    [FILE]: [2, 1],
    'books-index.json': [1, 1],
  })
  const both = await rawFile(FILE)
  expect(both.indexOf('status="done"')).toBeLessThan(both.indexOf('status="in-progress"'))
  expect(both).toMatch(record)
  // The "History" button lists both, newest first.
  await page.getByTestId('status-history-button').click()
  await expect(page.getByTestId('status-history-item')).toHaveCount(2)
  await expect(page.getByTestId('status-history-item').first()).toContainText(login)
  await page.keyboard.press('Escape')

  // A text save afterwards writes the whole file again; the status must survive it.
  await page.getByRole('button', { name: '上書き保存' }).first().click()
  await expect(page.getByText('GitHubに正常に保存されました！')).toBeVisible({ timeout: 30_000 })
  const afterText = await rawFile(FILE)
  expect(afterText).toMatch(/<revisionDesc[^>]*status="done"/)
  expect(afterText).toMatch(record)
  expect(afterText.match(/type="status"/g)).toHaveLength(2)

  await page.goto(`/ja/books?${new URLSearchParams({ owner: OWNER, repo: REPO, branch: BRANCH })}`)
  await expect(page.getByTestId('file-books-table')).toBeVisible({ timeout: 60_000 })
  await page.locator('[data-filter="done"]').click()
  const rows = page.getByTestId('file-books-table').locator('tbody tr')
  // Other books may be done already (people use the source branch), so look for this one.
  const row = rows.filter({ hasText: BOOK })
  await expect(row).toHaveCount(1)
  await expect(row.getByTestId('status-change').first()).toContainText(login)
  // Sorted by the latest status change, the book comes first even without the filter.
  await page.locator('[data-filter="all"]').click()
  await page.getByTestId('file-books-sort').selectOption('changed')
  await expect(rows.first()).toContainText(BOOK)
  await page.screenshot({ path: 'e2e/.report/ocr-books-status-list.png' })
})

// The bookmark (docs/plans/workflow-status.md (d)): kept in this browser, offered but never taken by itself.
test('remembers the page in this browser, offers it, and never overrides a link with a page', async ({ page }) => {
  const q = (extra: Record<string, string> = {}) => `/ja/editor?${new URLSearchParams({ gh_owner: OWNER, gh_repo: REPO, gh_path: FILE, gh_branch: BRANCH, ...extra })}`
  // A link with a page opens that page and saves it as the bookmark; nothing is offered.
  await page.goto(q({ page: '3' }))
  await expect(page.getByTestId('save-button')).toBeVisible({ timeout: 60_000 })
  await expect(page.getByTestId('bookmark-offer')).toHaveCount(0)
  await expect.poll(() => page.evaluate(() => localStorage.getItem('utsushi-bookmarks') ?? '')).toContain('"page":3')

  // No page in the link: the offer shows, and the editor stays on page 1 until it is accepted.
  await page.goto(q())
  await expect(page.getByTestId('bookmark-offer')).toBeVisible({ timeout: 60_000 })
  await expect(page).toHaveURL(/page=1(&|$)/)
  await expect(page.getByTestId('bookmark-continue')).toContainText('3')
  await page.getByTestId('bookmark-continue').click()
  await expect(page).toHaveURL(/page=3(&|$)/)
  await expect(page.getByTestId('bookmark-offer')).toHaveCount(0)

  // Another link with a page is followed as written, and does not offer anything.
  await page.goto(q({ page: '2' }))
  await expect(page.getByTestId('save-button')).toBeVisible({ timeout: 60_000 })
  await expect(page.getByTestId('bookmark-offer')).toHaveCount(0)
  await page.goto(q({ page: '3' }))
  await expect(page.getByTestId('save-button')).toBeVisible({ timeout: 60_000 })

  // The book list shows "continue" for it.
  await page.goto(`/ja/books?${new URLSearchParams({ owner: OWNER, repo: REPO, branch: BRANCH })}`)
  await expect(page.getByTestId('file-books-table')).toBeVisible({ timeout: 60_000 })
  const link = page.getByTestId('file-books-table').locator('tbody tr').filter({ hasText: BOOK }).getByTestId('book-continue')
  await expect(link).toHaveAttribute('href', /page=3/)
})

// The assignee (docs/plans/workflow-status.md (c)): off unless "assignment": true; one change line per assignment;
// several books in ONE commit; status changes and assignments do not disturb each other.
test('assigns one book from its screen and several from the list, each as one commit', async ({ page }) => {
  const login = GH_LOGIN ?? 'smoke'
  // Switch it on for the throwaway branch only: the settings file there gets "assignment": true.
  const cfgPath = '.tei-editor.json'
  const cfg = await gh(`/contents/${cfgPath}?ref=${BRANCH}`)
  const cfgJson = JSON.parse(Buffer.from(cfg.content, 'base64').toString('utf-8'))
  const switchedOn = JSON.stringify({ ...cfgJson, assignment: true }, null, 2) + '\n'
  await gh(`/contents/${cfgPath}`, {
    method: 'PUT',
    body: JSON.stringify({ message: 'Smoke: switch assignment on', content: Buffer.from(switchedOn).toString('base64'), sha: cfg.sha, branch: BRANCH }),
  })

  // The book screen: free text. One commit, one inserted line in the book file, the index entry gains "assignee".
  await page.goto(`/ja/editor?${new URLSearchParams({ gh_owner: OWNER, gh_repo: REPO, gh_path: FILE, gh_branch: BRANCH })}`)
  await page.getByTestId('left-tab-status').click({ timeout: 60_000 })
  const box = page.getByTestId('book-assignee')
  await expect(box).toBeVisible({ timeout: 60_000 })
  const before = (await gh(`/git/ref/heads/${BRANCH}`)).object.sha
  await box.getByTestId('book-assignee-toggle').click()
  await box.getByTestId('assignee-select').selectOption('__other')
  await box.getByTestId('assignee-text').fill('山田 smoke')
  await box.getByTestId('assignee-apply').click()
  await expect(page.getByText('担当者を GitHub に保存しました')).toBeVisible({ timeout: 30_000 })
  const one = await gh(`/compare/${before}...${BRANCH}`)
  expect(one.total_commits).toBe(1)
  expect(Object.fromEntries(one.files.map((f: { filename: string; additions: number; deletions: number }) => [f.filename, [f.additions, f.deletions]]))[FILE]).toEqual([1, 0])
  const afterOne = await rawFile(FILE)
  expect(afterOne).toMatch(new RegExp(`<change type="assignment" when="[0-9T:-]+Z" who="https://github.com/${login}"><name>山田 smoke</name></change>`))
  expect(afterOne.match(/type="status"/g)?.length ?? 0).toBe(2) // the status history from the first test is untouched

  // A status change afterwards keeps the assignment line, and a text save too.
  await page.getByTestId('book-status').locator('select').selectOption('in-progress')
  await expect.poll(async () => (await rawFile(FILE)).match(/type="status"/g)?.length ?? 0, { timeout: 30_000 }).toBe(3)
  await page.getByRole('button', { name: '上書き保存' }).first().click()
  await expect(page.getByText('GitHubに正常に保存されました！')).toBeVisible({ timeout: 30_000 })
  const afterText = await rawFile(FILE)
  expect(afterText.match(/type="assignment"/g)).toHaveLength(1)
  expect(afterText.match(/type="status"/g)).toHaveLength(3)

  // The list: tick this book and one other, assign a collaborator (the signed-in user): ONE commit, two books and the index.
  await page.goto(`/ja/books?${new URLSearchParams({ owner: OWNER, repo: REPO, branch: BRANCH })}`)
  await expect(page.getByTestId('file-books-table')).toBeVisible({ timeout: 60_000 })
  await expect(page.getByTestId('file-books-assignee-head')).toBeVisible()
  const rows = page.getByTestId('file-books-table').locator('tbody tr')
  const mine = rows.filter({ hasText: BOOK })
  await expect(mine.getByTestId('file-books-assignee')).toContainText('山田 smoke')
  const other = rows.filter({ hasNotText: BOOK }).first()
  const otherName = (await other.locator('td').nth(1).innerText()).trim()
  await mine.getByTestId('file-books-select').check()
  await other.getByTestId('file-books-select').check()
  await expect(page.getByTestId('file-books-selected-count')).toContainText('2')
  const bar = page.getByTestId('file-books-assign-bar')
  const sel = bar.getByTestId('assignee-select')
  // The collaborator list may not be readable with this token; free text works either way.
  if ((await sel.locator('option', { hasText: login }).count()) > 0) await sel.selectOption(login)
  else {
    await sel.selectOption('__other')
    await bar.getByTestId('assignee-text').fill(login)
  }
  const base = (await gh(`/git/ref/heads/${BRANCH}`)).object.sha
  await bar.getByTestId('assignee-apply').click()
  await expect(page.getByTestId('file-books-assign-note')).toContainText('2', { timeout: 30_000 })
  const bulk = await gh(`/compare/${base}...${BRANCH}`)
  expect(bulk.total_commits).toBe(1)
  expect((bulk.files as { filename: string }[]).map((f) => f.filename).sort()).toEqual([`docs/${otherName}.xml`, FILE, 'books-index.json'].sort())
  await expect(mine.getByTestId('file-books-assignee')).toContainText(login)
  expect(await rawFile(FILE)).toMatch(/type="assignment"[^>]*><name/g)
  expect((await rawFile(FILE)).match(/type="assignment"/g)).toHaveLength(2)

  // Filter by assignee and the CSV column.
  await page.getByTestId('file-books-assignee-filter').selectOption(login)
  await expect(rows.filter({ hasText: BOOK })).toHaveCount(1)
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByTestId('books-download-csv').click()])
  const csv = (await (await import('node:fs/promises')).readFile(await download.path(), 'utf-8')).replace(/^﻿/, '').split('\r\n')
  expect(csv[0].endsWith(',assignee')).toBe(true)
  expect(csv[1].endsWith(`,${login}`)).toBe(true)
  await page.screenshot({ path: 'e2e/.report/ocr-books-assignee-list.png' })
})
