import { test, expect, type Page } from '@playwright/test'

// On-screen alternatives to keys for touch: the finish / take-back / cancel buttons while
// placing polygon points, the add/remove-signs mode for a line, and the delete-point button.
// Runs against mocked /api/auth and /api/gh routes, like genetic-pan-resize.spec.ts.

const OWNER = 'demo'
const REPO = 'rousseau'
const PAGE_PATH = 'ms225/f001r.xml'
const IMAGE_URL = 'https://mock.local/f001r.svg'

const IMAGE_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="900" height="600" viewBox="0 0 900 600">
  <rect width="900" height="600" fill="#f7f1e3"/>
</svg>`

const signs = Array.from({ length: 12 }, (_, i) => {
  const x = 40 + (i % 6) * 140
  const y = 120 + Math.floor(i / 6) * 160
  return `<zone type="sign" xml:id="z_${i + 1}" ulx="${x}" uly="${y}" lrx="${x + 100}" lry="${y + 40}">
          <seg>w${i + 1}</seg>
        </zone>`
}).join('\n        ')

const XML = `<?xml version="1.0" encoding="UTF-8"?>
<TEI xmlns="http://www.tei-c.org/ns/1.0">
  <teiHeader>
    <fileDesc>
      <titleStmt>
        <title>Touch buttons</title>
      </titleStmt>
      <publicationStmt>
        <authority>GE Editor</authority>
        <idno type="ge-editor">ms225/f001r</idno>
      </publicationStmt>
      <sourceDesc>
        <p>Transcribed in GE Editor.</p>
      </sourceDesc>
    </fileDesc>
    <encodingDesc>
      <appInfo>
        <application ident="ge-editor-tei-profile" version="2">
          <label>GE Editor TEI profile</label>
        </application>
      </appInfo>
      <tagsDecl>
        <rendition xml:id="r_L_1" scheme="css">color: #e6194b</rendition>
      </tagsDecl>
    </encodingDesc>
    <profileDesc>
      <creation>
        <listChange ordered="true">
          <change xml:id="ch_L_1" n="First draft"/>
        </listChange>
      </creation>
    </profileDesc>
  </teiHeader>
  <facsimile>
    <surface ulx="0" uly="0" lrx="900" lry="600">
      <graphic url="${IMAGE_URL}"/>
      <zone type="layer" xml:id="L_1" n="First draft" change="#ch_L_1" rendition="#r_L_1">
        ${signs}
      </zone>
    </surface>
  </facsimile>
</TEI>
`

const b64 = (s: string) => Buffer.from(s, 'utf8').toString('base64')

async function mockRepo(page: Page) {
  await page.route('**/api/auth/session', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ user: { login: 'tester', name: 'Tester', email: null, image: null } }),
    }),
  )
  await page.route(IMAGE_URL, (route) => route.fulfill({ status: 200, contentType: 'image/svg+xml', body: IMAGE_SVG }))
  await page.route(`**/api/gh/repos/${OWNER}/${REPO}**`, (route) => {
    const p = decodeURIComponent(new URL(route.request().url()).pathname)
    const rel = p.slice(`/api/gh/repos/${OWNER}/${REPO}`.length)
    const json = (body: unknown) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) })
    if (rel === '' || rel === '/') return json({ default_branch: 'main' })
    if (rel === '/git/ref/heads/main' || rel === '/git/refs/heads/main') return json({ ref: 'refs/heads/main', object: { sha: 'sha-1' } })
    if (rel.startsWith('/git/commits/')) return json({ sha: 'sha-1', tree: { sha: 'tree-1' } })
    if (rel === '/contents/.tei-editor.json') {
      return json({ type: 'file', encoding: 'base64', sha: 'cfg-1', content: b64(JSON.stringify({ mode: 'genetic', profile: 'ge-v2' })) })
    }
    if (rel === `/contents/${PAGE_PATH}`) return json({ type: 'file', encoding: 'base64', sha: 'sha-1', content: b64(XML) })
    return route.fulfill({ status: 404, contentType: 'application/json', body: JSON.stringify({ message: `Not Found: ${rel}` }) })
  })
}

async function openEditor(page: Page) {
  await mockRepo(page)
  await page.goto(`/ja/editor?${new URLSearchParams({ gh_owner: OWNER, gh_repo: REPO, gh_path: PAGE_PATH })}`)
  await expect(page.getByRole('heading', { name: 'Touch buttons' })).toBeVisible()
  const overlay = page.getByTestId('ge-overlay')
  await expect(overlay.locator('rect')).toHaveCount(12)
  await expect(page.getByTestId('ge-read-only')).toHaveCount(0)
  // Wait for OpenSeadragon's opening animation to end.
  let prev = await overlay.boundingBox()
  await expect
    .poll(async () => {
      const now = await overlay.boundingBox()
      const still = Boolean(prev && now && Math.abs(prev.x - now.x) + Math.abs(prev.width - now.width) < 0.5)
      prev = now
      return still
    })
    .toBe(true)
}

/** A point of the image (900 x 600) as a position on the screen. */
async function imageToScreen(page: Page, x: number, y: number) {
  const b = (await page.getByTestId('ge-overlay').boundingBox())!
  return { x: b.x + (x / 900) * b.width, y: b.y + (y / 600) * b.height }
}

async function clickImage(page: Page, x: number, y: number) {
  const p = await imageToScreen(page, x, y)
  await page.mouse.click(p.x, p.y)
}

test('the buttons finish, take back and cancel the points of a polygon', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await openEditor(page)
  await page.getByTestId('ge-tool-polygon').click()
  const signs = page.getByTestId('ge-signs').locator('li')
  await expect(signs).toHaveCount(12)
  await expect(page.getByTestId('ge-pending-bar')).toHaveCount(0)

  // Two points: not enough to finish; one is taken back.
  await clickImage(page, 100, 450)
  await expect(page.getByTestId('ge-pending-bar')).toBeVisible()
  await clickImage(page, 300, 450)
  await expect(page.getByTestId('ge-pending').locator('circle')).toHaveCount(2)
  await expect(page.getByTestId('ge-pending-finish')).toBeDisabled()
  await page.getByTestId('ge-pending-undo').click()
  await expect(page.getByTestId('ge-pending').locator('circle')).toHaveCount(1)

  // Cancel drops everything.
  await page.getByTestId('ge-pending-cancel').click()
  await expect(page.getByTestId('ge-pending-bar')).toHaveCount(0)
  await expect(signs).toHaveCount(12)

  // Three points, then the button finishes the polygon.
  await clickImage(page, 100, 450)
  await clickImage(page, 300, 450)
  await clickImage(page, 200, 550)
  await expect(page.getByTestId('ge-pending-finish')).toBeEnabled()
  await page.getByTestId('ge-pending-finish').click()
  await expect(signs).toHaveCount(13)
  await expect(page.getByTestId('ge-pending-bar')).toHaveCount(0)
  expect(errors).toEqual([])
})

test('a tapped vertex can be deleted with the button', async ({ page }) => {
  await openEditor(page)
  await page.getByTestId('ge-tool-polygon').click()
  for (const [x, y] of [[100, 450], [300, 450], [300, 550], [100, 550]]) await clickImage(page, x, y)
  await page.getByTestId('ge-pending-finish').click()
  await page.getByTestId('ge-tool-select').click()
  await expect(page.getByTestId('ge-handle')).toHaveCount(4)
  await expect(page.getByTestId('ge-vertex-bar')).toHaveCount(0)
  await clickImage(page, 300, 450)
  await expect(page.getByTestId('ge-vertex-delete')).toBeVisible()
  await page.getByTestId('ge-vertex-delete').click()
  await expect(page.getByTestId('ge-handle')).toHaveCount(3)
  await expect(page.getByTestId('ge-vertex-bar')).toHaveCount(0)
})

test('the add/remove-signs mode toggles a sign in the selected line with a plain click', async ({ page }) => {
  await openEditor(page)
  await page.getByTestId('ge-tab-lines').click()
  await page.getByTestId('ge-tool-baseline').click()
  const a = await imageToScreen(page, 40, 150)
  const b = await imageToScreen(page, 700, 150)
  await page.mouse.move(a.x, a.y)
  await page.mouse.down()
  await page.mouse.move(b.x, b.y, { steps: 10 })
  await page.mouse.up()
  await expect(page.getByTestId('ge-line-row')).toHaveCount(1)
  await page.getByTestId('ge-line-row').locator('button').first().click()
  await page.getByTestId('ge-tool-select').click()
  const words = page.getByTestId('ge-line-editor').locator('[data-word]')
  const n0 = await words.count()

  const toggle = page.getByTestId('ge-line-toggle-mode')
  await expect(toggle).toHaveAttribute('aria-pressed', 'false')
  await toggle.click()
  await expect(toggle).toHaveAttribute('aria-pressed', 'true')
  // A sign of the first row (z_1 is at 40..140 x 120..160) is toggled by a plain click.
  await clickImage(page, 90, 140)
  await expect.poll(() => words.count()).not.toBe(n0)
  const n1 = await words.count()
  await clickImage(page, 90, 140)
  await expect.poll(() => words.count()).toBe(n0)
  expect(n1).not.toBe(n0)

  // Escape ends the mode.
  await page.keyboard.press('Escape')
  await expect(toggle).toHaveAttribute('aria-pressed', 'false')
})
