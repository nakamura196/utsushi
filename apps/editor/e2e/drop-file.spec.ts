import { test, expect, type Page } from '@playwright/test'

const tei = (text: string) => `<?xml version="1.0"?><TEI xmlns="http://www.tei-c.org/ns/1.0"><teiHeader/>
<facsimile><surface xml:id="s1" ulx="0" uly="0" lrx="100" lry="100"><zone xml:id="z1" ulx="1" uly="1" lrx="9" lry="90"/></surface></facsimile>
<text><body><p><pb n="1" facs="#s1"/><lb corresp="#z1" n="1" type="line"/>${text}</p></body></text></TEI>`

async function drag(page: Page, type: 'dragover' | 'drop', files: [string, string][]) {
  await page.evaluate(
    ({ type, files }) => {
      const data = new DataTransfer()
      for (const [name, body] of files) data.items.add(new File([body], name))
      document.body.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: data }))
    },
    { type, files },
  )
}

test('a TEI file dropped on the page opens', async ({ page }) => {
  await page.goto('/ja/editor')
  await expect(page.getByTestId('text-panel')).toBeVisible()
  await drag(page, 'dragover', [['a.xml', tei('甲')]])
  await expect(page.getByTestId('drop-overlay')).toBeVisible()
  await drag(page, 'drop', [['a.xml', tei('甲乙丙')]])
  await expect(page.getByTestId('drop-overlay')).toHaveCount(0)
  await expect(page.getByTestId('text-panel')).toContainText('甲乙丙')

  await drag(page, 'drop', [['a.jpg', '']])
  await expect(page.getByText('開けるのは .xml、.zip、フォルダです。')).toBeVisible()
  await expect(page.getByTestId('text-panel')).toContainText('甲乙丙')
})

test('a file dropped over edits is opened only when the user agrees', async ({ page }) => {
  await page.goto('/ja/editor?sample=english&page=1')
  const lines = page.locator('[data-line-key]')
  await expect(lines).toHaveCount(8)
  await lines.nth(2).click()
  await page.keyboard.press('Delete')
  await expect(page.getByTestId('undo-button')).toBeEnabled()

  page.once('dialog', (d) => d.dismiss())
  await drag(page, 'drop', [['a.xml', tei('甲乙丙')]])
  await expect(page.getByTestId('text-panel')).not.toContainText('甲乙丙')
  page.once('dialog', (d) => d.accept())
  await drag(page, 'drop', [['a.xml', tei('甲乙丙')]])
  await expect(page.getByTestId('text-panel')).toContainText('甲乙丙')
})
