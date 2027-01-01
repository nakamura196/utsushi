import { test, expect, type Page } from '@playwright/test'

async function openWithEdit(page: Page) {
  await page.goto('/ja')
  await page.goto('/ja/editor?sample=english&page=1')
  await expect(page.locator('[data-line-key]')).toHaveCount(8)
  await page.getByTestId('text-panel').getByRole('button', { name: '行を挿入' }).last().click()
  await expect(page.locator('[data-line-key]')).toHaveCount(9)
}

/** Do something that asks, and answer. Fails when nothing is asked. */
async function answer(page: Page, agree: boolean, act: () => Promise<unknown>) {
  const asked = page.waitForEvent('dialog').then((d) => (agree ? d.accept() : d.dismiss()))
  await Promise.all([asked, act()])
}

test('links and Back ask before edits are lost', async ({ page }) => {
  await openWithEdit(page)
  const save = page.getByTestId('save-button')
  await expect(save).toHaveAccessibleName(/未保存/)

  await answer(page, false, () => page.getByRole('link', { name: 'Utsushi' }).click())
  await page.getByTestId('left-tab-settings').click()
  await answer(page, false, () => page.locator('[data-testid="text-panel"] a[href*="/docs"]').first().click())
  await expect(page).toHaveURL(/\/ja\/editor/)
  await page.getByTestId('left-tab-text').click()
  await expect(page.locator('[data-line-key]')).toHaveCount(9)

  await answer(page, true, () => page.getByRole('link', { name: 'Utsushi' }).click())
  await expect(page).toHaveURL(/\/ja\/?$/)
})

test('the browser Back asks, and another page of the document does not', async ({ page }) => {
  await page.goto('/ja')
  await page.locator('a[href*="sample=english"]').first().click()
  await expect(page.locator('[data-line-key]')).toHaveCount(8)
  await page.getByTestId('text-panel').getByRole('button', { name: '行を挿入' }).last().click()
  await expect(page.locator('[data-line-key]')).toHaveCount(9)

  const asked: string[] = []
  page.on('dialog', (d) => {
    asked.push(d.message())
    void d.dismiss()
  })
  await page.getByRole('button', { name: /^次/ }).click()
  await expect(page).toHaveURL(/page=2/)
  await page.goBack()
  await expect(page).toHaveURL(/page=1/)
  // The link had no page; the editor added it. Still the same document.
  await page.goBack()
  await expect(page).not.toHaveURL(/page=/)
  expect(asked).toEqual([])
  await page.goBack()
  await expect.poll(() => asked.length).toBe(1)
  await page.waitForTimeout(500) // long enough for a second question, which would be a bug
  expect(asked).toHaveLength(1)
  await expect(page).toHaveURL(/sample=english/)
})

test('undoing past a save is an unsaved change, and back to it is not', async ({ page }) => {
  await openWithEdit(page)
  const save = page.getByTestId('save-button')
  const download = page.waitForEvent('download')
  await save.click()
  await download
  await expect(save).not.toContainText('未保存')
  await page.getByTestId('undo-button').click()
  await expect(save).toContainText('未保存')
  await page.getByTestId('redo-button').click()
  await expect(save).not.toContainText('未保存')
})

test('text still being typed counts when the tab is closed', async ({ page }) => {
  await page.goto('/ja/editor?sample=english&page=1')
  await expect(page.locator('[data-line-key]')).toHaveCount(8)
  await page.getByText('On the Composition of TEI').dblclick()
  await page.locator('[data-line-key] textarea').first().fill('typed')
  await answer(page, true, () => page.close({ runBeforeUnload: true }))
})
