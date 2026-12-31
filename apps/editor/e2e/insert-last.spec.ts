import { test, expect } from '@playwright/test'
import { MockGitHub } from './support/mock-github'
import { OCR_REPO, ocrRepoFiles } from './support/stage5-fixtures'

// The button after the last line can be pressed again and again without scrolling; the ones between lines leave the
// list where it is.
test('lines are added at the end one after another with the same press', async ({ page }) => {
  await new MockGitHub([{ ...OCR_REPO, files: ocrRepoFiles() }]).install(page)
  await page.setViewportSize({ width: 1200, height: 700 })
  await page.goto(`/ja/editor?gh_owner=${OCR_REPO.owner}&gh_repo=${OCR_REPO.repo}&gh_path=docs%2F001-01.xml&page=1`)
  const lines = page.locator('[data-line-key]')
  const insert = page.getByTestId('text-panel').getByRole('button', { name: '行を挿入' })
  await expect(lines).toHaveCount(1)
  for (let i = 0; i < 10; i++) await page.getByTestId('text-panel').getByRole('button', { name: '行を挿入' }).last().click()
  await expect(lines).toHaveCount(11)

  await insert.last().scrollIntoViewIfNeeded()
  await page.waitForTimeout(500)
  const at = (await insert.last().boundingBox())!
  // Real presses at one place on the screen: a click() would scroll to the button by itself.
  for (let i = 0; i < 5; i++) {
    await page.mouse.click(at.x + at.width / 2, at.y + at.height / 2)
    await expect(lines).toHaveCount(12 + i)
  }

  // In the middle the list does not go to the bottom.
  const middle = insert.nth(4)
  await middle.scrollIntoViewIfNeeded()
  await middle.click()
  await expect(lines).toHaveCount(17)
  await page.waitForTimeout(600)
  await expect(lines.nth(4)).toBeInViewport()
  await expect(insert.last()).not.toBeInViewport()
})

test('a page without lines has the button too', async ({ page }) => {
  await new MockGitHub([{ ...OCR_REPO, files: ocrRepoFiles() }]).install(page)
  await page.goto(`/ja/editor?gh_owner=${OCR_REPO.owner}&gh_repo=${OCR_REPO.repo}&gh_path=docs%2F001-01.xml&page=1`)
  const lines = page.locator('[data-line-key]')
  const insert = page.getByTestId('text-panel').getByRole('button', { name: '行を挿入' })
  await expect(lines).toHaveCount(1)
  page.on('dialog', (d) => void d.accept())
  await page.getByTestId('line-delete-button').click()
  await expect(lines).toHaveCount(0)
  await expect(insert).toHaveCount(1)
  await insert.click()
  await expect(lines).toHaveCount(1)
})
