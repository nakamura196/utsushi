import { test, expect } from '@playwright/test'
import { seal } from '../worker/src/seal'
import { SESSION_COOKIE } from '../worker/src/app'

// Book status in the OCR editor (docs/plans/ocr-books.md, Stage 2), against real GitHub.
// It writes, so it works on a throwaway branch copied from OCR_BOOKS_BRANCH and deletes it at the end;
// the branch people look at is never written. Not part of `pnpm e2e`. Run with `pnpm smoke:ocr-books-status`.
//
// Checks: choosing a status makes one commit that changes the revisionDesc start tag and adds one status record
// (who and when, docs/plans/status-by.md) in the book file, and one line of the index; a later text save keeps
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
  await select.selectOption('in-progress')
  await expect(page.getByText('本の状態を GitHub に保存しました')).toBeVisible({ timeout: 30_000 })
  await page.screenshot({ path: 'e2e/.report/ocr-books-status-editor.png' })

  const cmp = await gh(`/compare/${base}...${BRANCH}`)
  expect(cmp.total_commits).toBe(1)
  expect(cmp.commits[0].commit.message).toBe(`Set status of ${FILE} to in-progress`)
  const changes = Object.fromEntries(cmp.files.map((f: { filename: string; additions: number; deletions: number }) => [f.filename, [f.additions, f.deletions]]))
  expect(changes).toEqual({ [FILE]: [2, 1], 'books-index.json': [1, 1] })
  const login = GH_LOGIN ?? 'smoke'
  const record = new RegExp(`<change type="status" status="in-progress" when="[0-9T:-]+Z" who="https://github.com/${login}"/>`)
  expect(await rawFile(FILE)).toMatch(record)
  await expect(page.getByTestId('book-status').getByTestId('status-change')).toContainText(login)

  // A text save afterwards writes the whole file again; the status must survive it.
  await page.getByRole('button', { name: '上書き保存' }).first().click()
  await expect(page.getByText('GitHubに正常に保存されました！')).toBeVisible({ timeout: 30_000 })
  const afterText = await rawFile(FILE)
  expect(afterText).toMatch(/<revisionDesc[^>]*status="in-progress"/)
  expect(afterText).toMatch(record)
  expect(afterText.match(/type="status"/g)).toHaveLength(1)

  await page.goto(`/ja/books?${new URLSearchParams({ owner: OWNER, repo: REPO, branch: BRANCH })}`)
  await expect(page.getByTestId('file-books-table')).toBeVisible({ timeout: 60_000 })
  await page.locator('[data-filter="in-progress"]').click()
  const rows = page.getByTestId('file-books-table').locator('tbody tr')
  await expect(rows).toHaveCount(1)
  await expect(rows.first()).toContainText(BOOK)
  await expect(rows.first().getByTestId('status-change')).toContainText(login)
  // Sorted by the latest status change, the book comes first even without the filter.
  await page.locator('[data-filter="all"]').click()
  await page.getByTestId('file-books-sort').selectOption('changed')
  await expect(rows.first()).toContainText(BOOK)
  await page.screenshot({ path: 'e2e/.report/ocr-books-status-list.png' })
})

// A status list of the repository's own (docs/plans/workflow-status.md, Stage 1), on a second throwaway branch whose
// root `.tei-editor.json` gets four statuses: the editor offers their labels, writes the id, and the list filters by it.
test('uses the status list of .tei-editor.json', async ({ page }) => {
  const branch = `${BRANCH}-statuses`
  const ref = await gh(`/git/ref/heads/${SOURCE_BRANCH}`)
  await gh('/git/refs', { method: 'POST', body: JSON.stringify({ ref: `refs/heads/${branch}`, sha: ref.object.sha }) })
  try {
    const current = await gh(`/contents/.tei-editor.json?ref=${branch}`)
    const config = JSON.parse(Buffer.from(current.content, 'base64').toString('utf8'))
    config.statuses = [
      { id: 'todo', label: { ja: '準備済', en: 'Prepared' } },
      { id: 'in-progress', label: { ja: '作業中', en: 'In progress' } },
      { id: 'done', label: { ja: '作業完了', en: 'Work done' }, credit: true },
      { id: 'checked', label: { ja: '確認済', en: 'Checked' } },
    ]
    await gh('/contents/.tei-editor.json', {
      method: 'PUT',
      body: JSON.stringify({
        message: 'smoke: four statuses',
        content: Buffer.from(JSON.stringify(config, null, 2) + '\n').toString('base64'),
        sha: current.sha,
        branch,
      }),
    })

    await page.goto(`/ja/editor?${new URLSearchParams({ gh_owner: OWNER, gh_repo: REPO, gh_path: FILE, gh_branch: branch })}`)
    const select = page.getByTestId('book-status').locator('select')
    await expect(select).toBeVisible({ timeout: 60_000 })
    await expect(select.locator('option[value="checked"]')).toHaveText('確認済')
    await expect(select.locator('option[value="todo"]')).toHaveText('準備済')

    const base = (await gh(`/git/ref/heads/${branch}`)).object.sha
    await select.selectOption('checked')
    await expect(page.getByText('本の状態を GitHub に保存しました')).toBeVisible({ timeout: 30_000 })
    const cmp = await gh(`/compare/${base}...${branch}`)
    expect(cmp.total_commits).toBe(1)
    expect(cmp.commits[0].commit.message).toBe(`Set status of ${FILE} to checked`)
    const file = await (
      await fetch(`https://api.github.com/repos/${OWNER}/${REPO}/contents/${FILE}?ref=${branch}`, {
        headers: { authorization: `Bearer ${GH_TOKEN}`, accept: 'application/vnd.github.raw' },
      })
    ).text()
    expect(file).toMatch(/<revisionDesc[^>]*status="checked"/)

    await page.goto(`/ja/books?${new URLSearchParams({ owner: OWNER, repo: REPO, branch })}`)
    await expect(page.getByTestId('file-books-table')).toBeVisible({ timeout: 60_000 })
    const filter = page.locator('[data-filter="checked"]')
    await expect(filter).toContainText('確認済')
    await filter.click()
    const rows = page.getByTestId('file-books-table').locator('tbody tr')
    await expect(rows).toHaveCount(1)
    await expect(rows.first()).toContainText(BOOK)
    await expect(rows.first()).toContainText('確認済')
    await page.screenshot({ path: 'e2e/.report/ocr-books-status-custom-list.png' })
  } finally {
    await gh(`/git/refs/heads/${branch}`, { method: 'DELETE' }).catch((e) => console.error(e))
  }
})
