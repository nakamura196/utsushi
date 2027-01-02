import { test, expect } from '@playwright/test'
import { MockGitHub } from './support/mock-github'
import { OCR_REPO, ocrRepoFiles } from './support/stage5-fixtures'

// A long list of books: the heading row stays in the window while the page scrolls.
test.beforeEach(async ({ page }) => {
  const files = ocrRepoFiles()
  const path = Object.keys(files).find((f) => f.endsWith('books-index.json'))!
  const index = JSON.parse(files[path])
  const entry = index.books['002-01']
  for (let i = 4; i < 64; i++) {
    const name = `${String(i).padStart(3, '0')}-01`
    index.books[name] = { ...entry, file: `docs/${name}.xml` }
  }
  files[path] = JSON.stringify(index)
  await new MockGitHub([{ ...OCR_REPO, files }]).install(page)
})

const open = async (page: import('@playwright/test').Page, width: number) => {
  await page.setViewportSize({ width, height: 650 })
  await page.goto(`/ja/books?owner=${OCR_REPO.owner}&repo=${OCR_REPO.repo}`)
  await expect(page.getByTestId('file-books-table')).toBeVisible()
}

test('the heading row stays at the top while the books scroll', async ({ page }) => {
  await open(page, 1280)
  const head = page.getByTestId('file-books-table').locator('thead')
  expect((await head.boundingBox())!.y).toBeGreaterThan(100)
  await page.evaluate(() => window.scrollTo(0, 1500))
  await expect.poll(async () => Math.round((await head.boundingBox())!.y)).toBe(0)
  // It covers the rows under it, and still works.
  const box = (await head.boundingBox())!
  expect(await page.evaluate(([x, y]) => !!document.elementFromPoint(x, y)?.closest('thead'), [box.x + box.width / 2, box.y + box.height / 2])).toBe(true)
  await page.getByTestId('file-books-select-all').check()
  await expect(page.getByTestId('file-books-select').first()).toBeChecked()
  expect(await page.evaluate(() => window.scrollY)).toBe(1500)
})

test('a table wider than the window scrolls sideways, and the page does not', async ({ page }) => {
  await open(page, 420)
  const sideways = () => page.getByTestId('file-books-table').evaluate((t) => {
    const frame = t.parentElement!
    return [frame.scrollWidth > frame.clientWidth, getComputedStyle(frame).overflowX, document.documentElement.scrollWidth <= window.innerWidth]
  })
  expect(await sideways()).toEqual([true, 'auto', true])
  await page.setViewportSize({ width: 1280, height: 650 })
  await expect.poll(async () => (await sideways())[0]).toBe(false)
  await page.evaluate(() => window.scrollTo(0, 1500))
  await expect.poll(async () => Math.round((await page.getByTestId('file-books-table').locator('thead').boundingBox())!.y)).toBe(0)
})
