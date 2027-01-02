import { test, expect, type Page } from '@playwright/test'
import { readFileSync } from 'node:fs'
import JSZip from 'jszip'
import { MockGitHub } from './support/mock-github'
import { OCR_REPO, ocrRepoFiles } from './support/stage5-fixtures'

// Going to the book before or after from the editor, and the download of several books, against an in-memory GitHub.

const editor = (file: string, more = '') => `/ja/editor?gh_owner=${OCR_REPO.owner}&gh_repo=${OCR_REPO.repo}&gh_path=docs%2F${file}.xml${more}`
const books = `/ja/books?owner=${OCR_REPO.owner}&repo=${OCR_REPO.repo}`

async function start(page: Page, url: string, files = ocrRepoFiles()) {
  await page.setViewportSize({ width: 1400, height: 850 })
  const github = new MockGitHub([{ ...OCR_REPO, files }])
  await github.install(page)
  await page.goto(url)
  return github
}
const text = (page: Page) => page.locator('[data-line-key]').first()
const edit = async (page: Page) => {
  await page.getByTestId('text-panel').getByRole('button', { name: '行を挿入' }).last().click()
  await expect(page.getByTestId('save-button')).toHaveAccessibleName(/未保存/)
}
/** Nothing may be asked by the browser's own dialog. */
const noQuestion = (page: Page) => {
  const asked: string[] = []
  page.on('dialog', (d) => {
    asked.push(d.message())
    void d.dismiss()
  })
  return asked
}

test('the books before and after open at their first page', async ({ page }) => {
  await start(page, editor('002-01', '&page=3'))
  await expect(text(page)).toContainText('第3頁')
  await expect(page.getByTestId('prev-book')).toHaveText('001-01')
  await expect(page.getByTestId('next-book')).toHaveText('003-01')
  const asked = noQuestion(page)

  await page.getByTestId('next-book').click()
  await expect(page).toHaveURL(/003-01\.xml/)
  await expect(page.getByTestId('page-number')).toHaveText(/1 \/ 5/)
  await expect(text(page)).toContainText('第1頁')
  await expect(page.getByTestId('next-book')).toHaveCount(0) // the last one
  await expect(page.getByTestId('opening-book')).toHaveCount(0)

  // Edits go to the book that is open now.
  await page.getByTestId('prev-book').click()
  await expect(page.getByTestId('page-number')).toHaveText(/1 \/ 4/)
  await page.goBack()
  await page.goBack()
  await expect(page).toHaveURL(/003-01\.xml/)
  await expect(page.getByTestId('page-number')).toHaveText(/ \/ 5/)
  expect(asked).toEqual([])
})

test('with edits it asks: stay, go without saving, or save and go', async ({ page }) => {
  const github = await start(page, editor('001-01'))
  const asked = noQuestion(page)
  const original = github.read(OCR_REPO.owner, OCR_REPO.repo, 'docs/001-01.xml')!
  await expect(text(page)).toBeVisible()
  await edit(page)
  const dialog = page.getByTestId('leave-book-dialog')

  await page.getByTestId('next-book').click()
  await dialog.getByRole('button', { name: '移らない' }).click()
  await expect(dialog).toHaveCount(0)
  await expect(page).toHaveURL(/001-01\.xml/)
  await expect(page.getByTestId('save-button')).toHaveAccessibleName(/未保存 1/)

  await page.getByTestId('next-book').click()
  await page.getByTestId('leave-book-discard').click()
  await expect(dialog).toContainText('001-01.xml の修正は消えます')
  await dialog.getByRole('button', { name: '戻る' }).click()
  await expect(page.getByTestId('leave-book-save')).toBeVisible()
  await page.getByTestId('leave-book-discard').click()
  await page.getByTestId('leave-book-discard-ok').click()
  await expect(page.getByTestId('page-number')).toHaveText(/1 \/ 4/)
  await expect(page.getByTestId('save-button')).not.toHaveAccessibleName(/未保存/)
  expect(github.read(OCR_REPO.owner, OCR_REPO.repo, 'docs/001-01.xml')).toBe(original)

  await edit(page)
  await page.getByTestId('next-book').click()
  await page.getByTestId('leave-book-save').click()
  await expect(page.getByTestId('page-number')).toHaveText(/1 \/ 5/)
  const saved = github.read(OCR_REPO.owner, OCR_REPO.repo, 'docs/002-01.xml')!
  expect(saved).toContain('Records of Rites')
  expect(saved).not.toBe(ocrRepoFiles()['docs/002-01.xml'])
  expect(github.read(OCR_REPO.owner, OCR_REPO.repo, 'docs/001-01.xml')).toBe(original)
  expect(github.read(OCR_REPO.owner, OCR_REPO.repo, 'docs/003-01.xml')).toBe(ocrRepoFiles()['docs/003-01.xml'])
  expect(asked).toEqual([])
})

test('going to the book list asks the same', async ({ page }) => {
  const github = await start(page, editor('001-01'))
  const asked = noQuestion(page)
  await expect(text(page)).toBeVisible()
  await edit(page)
  const list = page.getByRole('link', { name: '本の一覧' })
  const dialog = page.getByTestId('leave-book-dialog')
  await list.click()
  await expect(dialog).toContainText('本の一覧 へ移りますか？')
  await dialog.getByRole('button', { name: '移らない' }).click()
  await expect(page).toHaveURL(/001-01\.xml/)
  await list.click()
  await page.getByTestId('leave-book-save').click()
  await expect(page.getByTestId('file-books-table')).toBeVisible()
  await expect(page).toHaveURL(/\/ja\/books\?/)
  expect(github.read(OCR_REPO.owner, OCR_REPO.repo, 'docs/001-01.xml')).not.toBe(ocrRepoFiles()['docs/001-01.xml'])

  // The top page too.
  await page.getByTestId('file-books-name').first().click()
  await expect(text(page)).toBeVisible()
  await edit(page)
  await page.getByRole('link', { name: 'Utsushi' }).click()
  await expect(dialog).toContainText('トップページ へ移りますか？')
  await page.getByTestId('leave-book-discard').click()
  await page.getByTestId('leave-book-discard-ok').click()
  await expect(page).toHaveURL(/\/ja\/?$/)
  await expect(text(page)).toHaveCount(0) // the editor is gone, and with it the question on going back
  await page.goBack()
  await expect(text(page)).toBeVisible()
  await list.click()
  await expect(page.getByTestId('file-books-table')).toBeVisible()

  // Without edits it just goes.
  await page.getByTestId('file-books-name').first().click()
  await expect(text(page)).toBeVisible()
  await list.click()
  await expect(page.getByTestId('file-books-table')).toBeVisible()
  expect(asked).toEqual([])
})

test('when saving fails nothing is left', async ({ page }) => {
  await start(page, editor('001-01'))
  await expect(text(page)).toBeVisible()
  await edit(page)
  await page.route('**/api/gh/**', (route) => (route.request().method() === 'GET' ? route.fallback() : route.fulfill({ status: 409, json: { message: 'conflict' } })))
  await page.getByTestId('next-book').click()
  await page.getByTestId('leave-book-save').click()
  await expect(page.getByTestId('leave-book-dialog')).toHaveCount(0)
  await expect(page).toHaveURL(/001-01\.xml/)
  await expect(page.getByTestId('save-button')).toHaveAccessibleName(/未保存 1/)
})

test('a book that cannot be opened leaves the present one as it is', async ({ page }) => {
  const files = ocrRepoFiles()
  delete files['docs/002-01.xml']
  await start(page, editor('001-01', '&page=2'), files)
  await expect(text(page)).toContainText('第2頁')
  await page.getByTestId('next-book').click()
  await expect(page.getByText('docs/002-01.xml を開けませんでした')).toBeVisible()
  await expect(page).toHaveURL(/001-01\.xml&page=2/)
  await expect(page.getByTestId('opening-book')).toHaveCount(0)
  await expect(text(page)).toContainText('第2頁')
})

test('"next" is on the left when the page buttons are that way round', async ({ page }) => {
  await start(page, editor('002-01'))
  const x = async (id: string) => (await page.getByTestId(id).boundingBox())!.x
  await expect(page.getByTestId('next-book')).toBeVisible()
  expect(await x('prev-book')).toBeLessThan(await x('next-book'))
  await page.getByTestId('left-tab-settings').click()
  await expect(page.getByText('ページ送り・前後の本')).toBeVisible()
  await page.getByRole('button', { name: /「次」を左に/ }).click()
  expect(await x('next-book')).toBeLessThan(await x('prev-book'))
})

test('the bar gives way in turn as the window gets narrower', async ({ page }) => {
  await start(page, editor('003-01'))
  const status = page.getByTestId('bar-book-status')
  const number = page.getByTestId('prev-book').locator('span')
  const folder = page.getByRole('heading', { level: 2 }).getByText('docs/')
  const person = status.getByText('alice')
  await expect(status).toContainText('完了')
  await status.click() // only to be read
  await expect(page.getByTestId('status-panel')).toHaveCount(0)
  const shown = async (width: number) => {
    await page.setViewportSize({ width, height: 850 })
    const all = { number, folder, person, status }
    const seen: string[] = []
    for (const [k, v] of Object.entries(all)) if (await v.isVisible()) seen.push(k)
    return seen.join(' ')
  }
  expect(await shown(1150)).toBe('number folder person status')
  expect(await shown(1000)).toBe('folder person status')
  expect(await shown(900)).toBe('person status')
  expect(await shown(830)).toBe('status')
  // Two rows: the status is beside the file, above the page buttons.
  expect(await shown(780)).toBe('person status')
  const box = async (id: string) => (await page.getByTestId(id).boundingBox())!
  expect((await box('bar-book-status')).y).toBeLessThan((await box('page-nav')).y - 10)
  expect((await box('bar-book-status')).x).toBeGreaterThan((await box('prev-book')).x)
  expect(await shown(570)).toBe('person status')
  expect(await shown(540)).toBe('status')
  expect(await shown(445)).toBe('status')
  expect(await shown(425)).toBe('')
})

test('status and assignee stand under each other, and their windows open inside the page', async ({ page }) => {
  await start(page, editor('003-01'))
  await page.getByTestId('left-tab-status').click()
  const panel = (await page.getByTestId('status-panel').boundingBox())!
  await page.getByTestId('status-history-button').click()
  expect((await page.getByTestId('status-history').boundingBox())!.x).toBeGreaterThanOrEqual(panel.x)
  await page.keyboard.press('Escape')
  await page.getByTestId('book-assignee-toggle').click()
  expect((await page.getByTestId('book-assignee').getByRole('dialog').boundingBox())!.x).toBeGreaterThanOrEqual(panel.x)
  // A line for each, beside the image and below it.
  await page.keyboard.press('Escape')
  const height = async (id: string) => (await page.getByTestId(id).boundingBox())!.height
  await page.setViewportSize({ width: 1600, height: 850 })
  expect(await height('book-status')).toBeLessThan(45)
  await page.setViewportSize({ width: 900, height: 850 })
  expect(await height('book-status')).toBeLessThan(45)
  expect(await height('book-assignee')).toBeLessThan(45)
  const [first, second] = [(await page.getByTestId('book-status').boundingBox())!, (await page.getByTestId('book-assignee').boundingBox())!]
  expect(second.y - (first.y + first.height)).toBeLessThan(12)
  const y = async (id: string) => (await page.getByTestId(id).boundingBox())!.y
  expect(await y('book-assignee')).toBeGreaterThan(await y('book-status'))
})

test('drawing ends with the page it was started on', async ({ page }) => {
  await start(page, editor('001-01'))
  const button = page.getByTestId('add-region-button')
  await expect(page.locator('.openseadragon-canvas').first()).toBeVisible()
  await expect(async () => {
    await button.click()
    await expect(button).toHaveText('描画停止', { timeout: 500 })
  }).toPass()
  await page.getByTestId('next-page-button').click()
  await expect(page.getByTestId('page-number')).toHaveText(/2 \/ /)
  await expect(button).toHaveText('領域追加')
})

test('chosen books are downloaded as they are on GitHub', async ({ page }) => {
  await start(page, books)
  const files = ocrRepoFiles()
  const button = page.getByTestId('books-download-xml')
  await expect(button).toBeDisabled()
  const row = (n: string) => page.getByTestId('file-books-table').getByRole('row').filter({ hasText: n })

  await row('001-01').getByTestId('file-books-select').check()
  const one = page.waitForEvent('download')
  await button.click()
  expect((await one).suggestedFilename()).toMatch(/^001-01_\d{8}_\d{6}\.xml$/)
  expect(readFileSync(await (await one).path(), 'utf8')).toBe(files['docs/001-01.xml'])

  await row('003-01').getByTestId('file-books-select').check()
  await expect(button).toHaveText(/2 冊/)
  const two = page.waitForEvent('download')
  await button.click()
  expect((await two).suggestedFilename()).toMatch(/^books-tei-xml-\d{8}_\d{6}\.zip$/)
  const zip = await JSZip.loadAsync(readFileSync(await (await two).path()))
  expect(Object.keys(zip.files).sort()).toEqual(['001-01.xml', '003-01.xml'])
  expect(await zip.file('003-01.xml')!.async('string')).toBe(files['docs/003-01.xml'])
})

test('Shift ticks the books between', async ({ page }) => {
  await start(page, books)
  const box = page.getByTestId('file-books-select')
  await box.nth(0).click()
  await box.nth(2).click({ modifiers: ['Shift'] })
  await expect(box.nth(1)).toBeChecked()
  await expect(page.getByTestId('books-download-xml')).toHaveText(/3 冊/)
  await box.nth(1).click()
  await expect(box.nth(1)).not.toBeChecked()
  await expect(page.getByTestId('books-download-xml')).toHaveText(/2 冊/)
})

test('no download when one of the books cannot be read', async ({ page }) => {
  const files = ocrRepoFiles()
  delete files['docs/002-01.xml']
  await start(page, books, files)
  await page.getByTestId('file-books-select-all').check()
  let downloads = 0
  page.on('download', () => downloads++)
  await page.getByTestId('books-download-xml').click()
  await expect(page.getByTestId('books-download-error')).toContainText('docs/002-01.xml')
  expect(downloads).toBe(0)
})

test('the button to delete a region is there while one is selected, and nothing moves for it', async ({ page }) => {
  await start(page, editor('001-01'))
  const remove = page.getByTestId('delete-region-button')
  const x = async () => (await page.getByTestId('page-nav').boundingBox())!.x
  await expect(text(page)).toBeVisible()
  await expect(remove).toBeHidden()
  const before = await x()
  await text(page).click()
  await expect(remove).toBeVisible()
  expect(await x()).toBe(before)
})

test('in two rows the region buttons are one over the other, at the right', async ({ page }) => {
  await start(page, editor('001-01'))
  await expect(text(page)).toBeVisible()
  await page.setViewportSize({ width: 600, height: 850 })
  await text(page).click()
  const box = async (id: string) => (await page.getByTestId(id).boundingBox())!
  const [bar, remove, add] = [await box('editor-bar'), await box('delete-region-button'), await box('add-region-button')]
  expect(remove.y).toBeLessThan(add.y - 10)
  expect(bar.x + bar.width - (add.x + add.width)).toBeLessThan(16)
})
