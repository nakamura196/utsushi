import { test, expect } from '@playwright/test'
import { MockGitHub } from './support/mock-github'
import { GENETIC_REPO, OCR_REPO, geneticRepoFiles, ocrRepoFiles } from './support/stage5-fixtures'

// The workflow tour (docs/plans/workflow-status.md, Stage 5b), against an in-memory GitHub (e2e/support/mock-github.ts).
// Top page -> GitHub page -> book list -> canvas list -> select a range -> change -> open the editor at a canvas
// -> back; first with an OCR repository (one TEI file per book), then with a genetic one (one file per page).
// No token and no network are needed; the same flow is what a demo video records.

test.use({ locale: 'en-US', video: 'on' })

const ocr = `${OCR_REPO.owner}/${OCR_REPO.repo}`
const genetic = `${GENETIC_REPO.owner}/${GENETIC_REPO.repo}`
// An OCR surface id (see e2e/support/stage5-fixtures.ts).
const c = (n: number) => `c00101p${n}`

/** The picture of the open editor really loaded (OpenSeadragon drew it, no "Unable to open"). */
async function expectImageLoaded(page: import('@playwright/test').Page) {
  await expect(page.locator('.openseadragon-canvas canvas').first()).toBeVisible({ timeout: 30_000 })
  await expect.poll(() => page.evaluate(() => document.querySelector('.openseadragon-container')?.textContent ?? ''), { timeout: 15_000 }).not.toMatch(/Unable to open/)
}

async function openRepoBookView(page: import('@playwright/test').Page, name: string) {
  await page.goto('/en')
  await page.getByRole('link', { name: /Browse GitHub/i }).first().click()
  await expect(page).toHaveURL(/\/en\/github/)
  await page.getByText(name.split('/')[1], { exact: true }).first().click()
  await page.getByRole('link', { name: 'Open the book view' }).click()
  await expect(page).toHaveURL(/\/en\/books/)
}

test('OCR repository: book list, canvas list, change a range in one commit, open the editor at a canvas', async ({ page }) => {
  const github = new MockGitHub([{ ...OCR_REPO, files: ocrRepoFiles() }])
  await github.install(page)
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  const imageResponses: string[] = []
  page.on('response', (r) => r.url().startsWith('https://img.example.org/') && imageResponses.push(`${r.url()} ${r.status()}`))

  await openRepoBookView(page, ocr)

  // Book list: one name or "several", one status or the counts.
  const table = page.getByTestId('file-books-table')
  await expect(table).toBeVisible()
  const row = (shelf: string) => table.getByRole('row').filter({ hasText: shelf })
  await expect(row('001-01').getByTestId('file-books-assignee')).toHaveText('several')
  await expect(row('001-01').getByTestId('file-books-status-counts')).toBeVisible()
  await expect(row('002-01').getByTestId('file-books-assignee')).toHaveText('—')
  await expect(row('003-01').getByTestId('file-books-assignee')).toHaveText('alice')
  await expect(row('003-01').getByTestId('file-books-status').getByText('Done')).toBeVisible()

  // Opening a book shows its canvases.
  // As before Stage 5, the shelf number opens the editor; "Pages" opens the canvas list.
  await expect(row('001-01').getByTestId('file-books-name')).toHaveAttribute('href', /\/editor\?/)
  await row('001-01').getByTestId('file-books-open').click()
  await expect(page).toHaveURL(/file=docs%2F001-01\.xml/)
  const canvases = page.getByTestId('canvas-table')
  await expect(canvases.getByTestId('canvas-row')).toHaveCount(6)
  const canvasRow = (n: number) => canvases.locator(`[data-canvas="${c(n)}"]`)
  await expect(canvasRow(1).getByTestId('canvas-assignee')).toHaveText('alice')
  await expect.poll(() => canvasRow(1).locator('img').evaluate((i: HTMLImageElement) => i.complete && i.naturalWidth > 0)).toBe(true)
  await expect(canvasRow(6).getByTestId('canvas-assignee')).toHaveText('bob')

  // Filter by assignee, then tick a range with Shift and change it.
  await page.getByTestId('canvas-assignee-filter').selectOption('bob')
  await expect(canvases.getByTestId('canvas-row')).toHaveCount(3)
  await page.getByTestId('canvas-assignee-filter').selectOption('')
  await expect(canvases.getByTestId('canvas-row')).toHaveCount(6)

  await canvasRow(4).getByTestId('canvas-select').click()
  await canvasRow(6).getByTestId('canvas-select').click({ modifiers: ['Shift'] })
  await expect(page.getByTestId('canvas-selected-count')).toHaveText('3 selected')
  await page.getByTestId('assignee-select').selectOption('alice')
  await page.getByTestId('canvas-bulk-status').selectOption('done')
  await page.getByTestId('assignee-apply').click()
  await expect(page.getByTestId('canvas-note')).toContainText('Changed 3 pages')
  await expect(canvasRow(5).getByTestId('canvas-assignee')).toHaveText('alice')
  await expect(canvasRow(5)).toContainText('Done')

  // ONE commit: the book file and its index entry; the lines name the three canvases.
  expect(github.commits).toHaveLength(1)
  expect(github.commits[0].paths.sort()).toEqual(['books-index.json', 'docs/001-01.xml'])
  const written = github.read(OCR_REPO.owner, OCR_REPO.repo, 'docs/001-01.xml')!
  expect(written).toContain(`target="#${c(4)} #${c(5)} #${c(6)}"`)

  // Row click opens the editor at that canvas; "Back" returns to the list.
  await canvasRow(3).getByRole('link', { name: 'Page 3' }).click()
  await expect(page).toHaveURL(/\/en\/editor\?.*page=3/)
  await page.getByTestId('left-tab-status').click()
  await expect(page.getByTestId('book-status')).toBeVisible()
  // The status in the file panel is the WHOLE book's, as before Stage 5: the pages differ, so it says so.
  await expect(page.getByTestId('book-status').locator('select')).toHaveValue('mixed')
  // Pages 4-6 were just given to alice, so every page is alice's: one name.
  await expect(page.getByTestId('book-assignee')).toContainText('alice')
  // The page image is IIIF-style with no info.json: the 404 is answered, then the plain picture opens.
  await expectImageLoaded(page)
  expect(imageResponses.some((r) => r.endsWith('/info.json 404'))).toBe(true)
  expect(imageResponses.some((r) => r.endsWith('default.jpg 200'))).toBe(true)
  // Choosing a status there applies to every page: one line without @target, written with the index.
  const before = github.commits.length
  await page.getByTestId('book-status').locator('select').selectOption('done')
  await expect(page.getByTestId('book-status').locator('select')).toHaveValue('done')
  expect(github.commits).toHaveLength(before + 1)
  const whole = github.read(OCR_REPO.owner, OCR_REPO.repo, 'docs/001-01.xml')!
  expect(whole.match(/<change type="status"[^>]*status="done"[^>]*>/g)?.some((l) => !l.includes('target='))).toBe(true)
  await page.goBack()
  await expect(page.getByTestId('canvas-table')).toBeVisible()

  // Back in the book list the aggregate has moved: one name now, and one status (every page is done).
  await page.getByRole('navigation', { name: 'breadcrumb' }).getByRole('link', { name: 'Books', exact: true }).click()
  await expect(row('001-01').getByTestId('file-books-assignee')).toHaveText('alice')
  await expect(row('001-01').getByTestId('file-books-status-counts')).toHaveCount(0)
  await expect(row('001-01')).toContainText('Done')
  expect(errors).toEqual([])
})

test('genetic repository: the canvas list of a book, a range, thumbnails, and the page editor', async ({ page }) => {
  const github = new MockGitHub([{ ...GENETIC_REPO, files: geneticRepoFiles() }])
  await github.install(page)
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  const imageResponses: string[] = []
  page.on('response', (r) => r.url().startsWith('https://img.example.org/') && imageResponses.push(`${r.url()} ${r.status()}`))

  await openRepoBookView(page, genetic)
  // The same book list as OCR: ms225 is split between two people; its cover is the first page image.
  const table = page.getByTestId('file-books-table')
  const row = table.getByRole('row').filter({ hasText: 'ms225' })
  await expect(row.getByTestId('file-books-assignee')).toHaveText('several')
  await expect(row.getByTestId('file-books-status-counts')).toBeVisible()
  await expect(table.getByRole('row').filter({ hasText: 'ms226' }).getByTestId('file-books-assignee')).toHaveText('—')
  await expect.poll(() => row.getByTestId('file-books-cover').locator('img').evaluate((i: HTMLImageElement) => i.complete && i.naturalWidth > 0)).toBe(true)
  await row.getByTestId('file-books-open').click()
  await expect(page).toHaveURL(/book=ms225/)

  // The canvas list is the first view; thumbnails are one click away.
  const canvases = page.getByTestId('canvas-table')
  await expect(canvases.getByTestId('canvas-row')).toHaveCount(5)
  await expect(canvases.locator('[data-canvas="ms225/f001r.xml"]').getByTestId('canvas-assignee')).toHaveText('alice')
  await expect(canvases.locator('[data-canvas="ms225/f002r.xml"]').getByTestId('canvas-assignee')).toHaveText('bob')
  await page.getByTestId('view-thumbnails').click()
  await expect(page.locator('ol > li').first()).toBeVisible()
  await expect.poll(() => page.locator('ol > li img').first().evaluate((i: HTMLImageElement) => i.complete && i.naturalWidth > 0)).toBe(true)
  await page.getByTestId('view-table').click()
  await expect(canvases).toBeVisible()

  // Range: f002v .. f003r, assign alice and set done, in one commit.
  await canvases.locator('[data-canvas="ms225/f002v.xml"]').getByTestId('canvas-select').click()
  await canvases.locator('[data-canvas="ms225/f003r.xml"]').getByTestId('canvas-select').click({ modifiers: ['Shift'] })
  await expect(page.getByTestId('canvas-selected-count')).toHaveText('2 selected')
  await page.getByTestId('assignee-select').selectOption('alice')
  await page.getByTestId('canvas-bulk-status').selectOption('done')
  await page.getByTestId('assignee-apply').click()
  await expect(page.getByTestId('canvas-note')).toContainText('Changed 2 pages')
  await expect(canvases.locator('[data-canvas="ms225/f003r.xml"]').getByTestId('canvas-assignee')).toHaveText('alice')
  expect(github.commits).toHaveLength(1)
  expect(github.commits[0].paths.sort()).toEqual(['ms225/f002v.xml', 'ms225/f003r.xml'])
  expect(github.read(GENETIC_REPO.owner, GENETIC_REPO.repo, 'ms225/f003r.xml')).toContain('type="assignment"')

  // Open a page in the genetic editor, then back to the list.
  await canvases.locator('[data-canvas="ms225/f001r.xml"]').getByRole('link').first().click()
  await expect(page.locator('[data-editor-mode="genetic"]')).toBeVisible({ timeout: 30_000 })
  await expectImageLoaded(page)
  expect(imageResponses.some((r) => r.endsWith('/f001r.jpg 200'))).toBe(true)
  await page.goBack()
  await expect(page.getByTestId('canvas-table')).toBeVisible()
  expect(errors).toEqual([])
})
