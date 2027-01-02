import { readFileSync } from 'node:fs'
import { test, expect, type Page } from '@playwright/test'
import { MockGitHub } from './support/mock-github'
import { OCR_REPO, ocrRepoFiles } from './support/stage5-fixtures'

// A save must not take away what someone else, or another window, has saved in the meantime.

const PATH = 'docs/001-01.xml'
const { owner, repo } = OCR_REPO
const url = `/ja/editor?gh_owner=${owner}&gh_repo=${repo}&gh_path=docs%2F001-01.xml`
const read = (g: MockGitHub) => g.read(owner, repo, PATH)!

async function start(page: Page, files = ocrRepoFiles()) {
  await page.setViewportSize({ width: 1400, height: 850 })
  const github = new MockGitHub([{ ...OCR_REPO, files }])
  await github.install(page)
  await page.goto(url)
  await expect(page.locator('[data-line-key]').first()).toContainText('第1頁')
  return github
}
async function type(page: Page, text: string) {
  await page.locator('[data-line-key] p').first().dblclick()
  await page.locator('[data-line-key] textarea').fill(text)
  await page.keyboard.press('Enter')
}
const save = (page: Page) => page.getByTestId('save-button').click()

test('a text saved by someone else is not overwritten', async ({ page }) => {
  const github = await start(page)
  github.edit(owner, repo, PATH, (s) => s.replace('第2頁', '第二頁'))
  const theirs = read(github)
  await type(page, '自分の校正')
  await save(page)
  const dialog = page.getByTestId('keep-edits-dialog')
  await expect(dialog).toContainText('保存しませんでした')
  const file = page.waitForEvent('download')
  await dialog.getByRole('button', { name: 'XML をダウンロード' }).click()
  expect(readFileSync(await (await file).path(), 'utf8')).toContain('自分の校正')
  await dialog.getByRole('button', { name: '閉じる' }).click()
  await expect(page.getByTestId('save-button')).toHaveAccessibleName(/未保存/)
  expect(read(github)).toBe(theirs)
})

test('a status set in the book list meanwhile is kept, save after save', async ({ page }) => {
  const github = await start(page)
  github.edit(owner, repo, PATH, (s) => s.replace('</revisionDesc>', '<change type="status" status="done" when="2027-01-01T00:00:00Z"/></revisionDesc>'))
  for (const text of ['一回目', '二回目']) {
    await type(page, text)
    await save(page)
    await expect.poll(() => read(github)).toContain(text)
    await expect(page.getByTestId('save-button')).not.toHaveAccessibleName(/未保存/)
    expect(read(github)).toContain('when="2027-01-01T00:00:00Z"')
  }
})

test('the status and the assignee set on this screen do not stop its saves', async ({ page }) => {
  const github = await start(page)
  const counts = () => ['status', 'assignment'].map((type) => read(github).split(`<change type="${type}"`).length - 1)
  const [statuses, assignments] = counts()
  await type(page, '一回目')
  await save(page)
  await expect.poll(() => read(github)).toContain('一回目')
  await page.getByTestId('left-tab-status').click()
  const choice = page.getByTestId('book-status').getByRole('combobox').first()
  const now = await choice.inputValue()
  await choice.selectOption(now === 'done' ? 'in-progress' : 'done')
  await expect.poll(counts).toEqual([statuses + 1, assignments])
  await page.getByRole('button', { name: /^担当: / }).click()
  await page.getByTestId('assignee-select').selectOption('bob')
  await page.getByTestId('assignee-apply').click()
  await expect.poll(counts).toEqual([statuses + 1, assignments + 1])
  await page.getByTestId('left-tab-text').click()
  for (const text of ['二回目', '三回目']) {
    await type(page, text)
    await save(page)
    await expect.poll(() => read(github)).toContain(text)
    await expect(page.getByTestId('save-button')).not.toHaveAccessibleName(/未保存/)
    expect(counts()).toEqual([statuses + 1, assignments + 1])
  }
  await expect(page.getByTestId('keep-edits-dialog')).toBeHidden()
})

test('a region left without text on another page is named when saving', async ({ page }) => {
  const files = ocrRepoFiles()
  files[PATH] = files[PATH].replace(/(<lb [^>]*\/>)[^<]*第2頁[^<]*/, '$1')
  const github = await start(page, files)
  await type(page, '校正')
  await save(page)
  await expect(page.getByText('未翻刻の領域が 1 件あります（2 ページ）。')).toBeVisible()
  expect(read(github)).toContain('校正')
})

test('with a dead sign-in the edits are there again afterwards', async ({ page }) => {
  await start(page)
  await type(page, '消えない校正')
  await page.route('**/api/auth/signout', (r) => r.fulfill({ status: 200, body: '{}' }))
  await page.route('**/api/auth/signin**', (r) => r.fulfill({ status: 302, headers: { location: url } }))
  let dead = true
  await page.route('**/api/gh/**', (r) => (dead ? r.fulfill({ status: 401, contentType: 'application/json', body: '{"message":"Bad credentials"}' }) : r.fallback()))
  const asked: string[] = []
  page.on('dialog', (d) => {
    asked.push(d.type())
    void d.accept()
  })
  const back = page.waitForRequest('**/api/auth/signin**')
  await save(page)
  await back
  dead = false
  await page.goto(url)
  await expect(page.locator('[data-line-key]').first()).toContainText('消えない校正')
  expect(asked).toEqual([])
})

test('a book of more than 1 MB opens and is saved', async ({ page }) => {
  const files = ocrRepoFiles()
  await page.setViewportSize({ width: 1400, height: 850 })
  const github = new MockGitHub([{ ...OCR_REPO, files }])
  await github.install(page)
  // GitHub leaves the content of such a file out of this answer.
  await page.route(/\/contents\/docs(%2F|\/)001-01\.xml/, (r) =>
    r.request().method() === 'GET'
      ? r.fulfill({ contentType: 'application/json', body: JSON.stringify({ type: 'file', name: '001-01.xml', path: PATH, sha: 'big', size: 1_500_000, encoding: 'none', content: '' }) })
      : r.fallback(),
  )
  await page.route('**/git/blobs/big', (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify({ sha: 'big', encoding: 'base64', content: Buffer.from(read(github), 'utf8').toString('base64') }) }))
  await page.goto(url)
  await expect(page.locator('[data-line-key]').first()).toContainText('第1頁')
  await type(page, '大きな本')
  await save(page)
  await expect.poll(() => read(github)).toContain('大きな本')
})

test('when the edits cannot be kept, a dead sign-in does not take the page away', async ({ page }) => {
  await start(page)
  await type(page, '残せない校正')
  await page.evaluate(() => {
    Storage.prototype.setItem = () => {
      throw new DOMException('full', 'QuotaExceededError')
    }
  })
  let left = 0
  await page.route('**/api/auth/signout', (r) => r.fulfill({ status: 200, body: '{}' }))
  await page.route('**/api/auth/signin**', (r) => {
    left++
    return r.fulfill({ contentType: 'text/html', body: 'sign in' })
  })
  await page.route('**/api/gh/**', (r) => r.fulfill({ status: 401, contentType: 'application/json', body: '{"message":"Bad credentials"}' }))
  await save(page)
  const dialog = page.getByTestId('keep-edits-dialog')
  await expect(dialog).toContainText('サインインが切れました')
  await expect(page.getByTestId('trial-save-dialog')).toBeHidden()
  expect(left).toBe(0)
  const file = page.waitForEvent('download')
  await dialog.getByRole('button', { name: 'XML をダウンロード' }).click()
  expect(readFileSync(await (await file).path(), 'utf8')).toContain('残せない校正')
  page.on('dialog', (d) => void d.accept())
  await dialog.getByRole('button', { name: 'サインインの画面へ' }).click()
  await expect.poll(() => left).toBe(1)
})
