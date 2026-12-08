import { test, expect, type Page } from '@playwright/test'

// Moving the image while a drawing tool is on, and resizing the boxes of the side
// panel. Asked for by a transcriber (2026-12-07): with the baseline tool every
// drag drew a line, so the image could not be moved; and the list of a layer's
// regions was too short to see several words in a row.
// Runs against mocked /api/auth and /api/gh routes, like genetic-baselines.spec.ts.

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
        <title>Pan and resize</title>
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
  await expect(page.getByRole('heading', { name: 'Pan and resize' })).toBeVisible()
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
  return overlay
}

test('Space + drag and the arrow keys move the image with the baseline tool on', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  const overlay = await openEditor(page)

  await page.getByTestId('ge-tool-baseline').click()
  await page.getByTestId('ge-tab-lines').click()
  await expect(page.getByTestId('ge-line-row')).toHaveCount(0)

  const before = (await overlay.boundingBox())!
  const viewer = (await page.getByTestId('ge-viewer').boundingBox())!
  const cx = viewer.x + viewer.width / 2
  const cy = viewer.y + viewer.height / 2

  // Space held: the drag moves the image and draws nothing.
  await page.keyboard.down('Space')
  await page.mouse.move(cx, cy)
  await page.mouse.down()
  await page.mouse.move(cx + 150, cy + 60, { steps: 10 })
  await page.mouse.up()
  await page.keyboard.up('Space')
  await expect.poll(async () => (await overlay.boundingBox())!.x - before.x).toBeGreaterThan(100)
  await expect(page.getByTestId('ge-line-row')).toHaveCount(0)

  // Without Space, the same drag draws a baseline again.
  await page.mouse.move(cx - 100, cy)
  await page.mouse.down()
  await page.mouse.move(cx + 50, cy, { steps: 10 })
  await page.mouse.up()
  await expect(page.getByTestId('ge-line-row')).toHaveCount(1)

  // An arrow key moves the image (focus is not in a text field).
  const beforeArrow = (await overlay.boundingBox())!
  await page.keyboard.press('ArrowRight')
  // OpenSeadragon keeps part of the image on screen, so the move can be shorter than the 80 px asked for.
  await expect.poll(async () => beforeArrow.x - (await overlay.boundingBox())!.x).toBeGreaterThan(20)

  expect(errors).toEqual([])
})

test('a drag held near the edge of the viewer scrolls the image', async ({ page }) => {
  const overlay = await openEditor(page)
  await page.getByTestId('ge-tool-baseline').click()
  await page.getByTestId('ge-tab-lines').click()

  const viewer = (await page.getByTestId('ge-viewer').boundingBox())!
  const before = (await overlay.boundingBox())!
  const y = viewer.y + viewer.height / 2
  await page.mouse.move(viewer.x + viewer.width / 2, y)
  await page.mouse.down()
  await page.mouse.move(viewer.x + viewer.width - 8, y, { steps: 10 })
  // Hold still at the right edge: the image keeps scrolling left.
  await expect.poll(async () => before.x - (await overlay.boundingBox())!.x, { timeout: 5000 }).toBeGreaterThan(60)
  await page.mouse.up()
  await expect(page.getByTestId('ge-line-row')).toHaveCount(1)
})

test('the boxes of the side panel can be resized, and the size is remembered', async ({ page }) => {
  await openEditor(page)
  const layersBox = page.getByTestId('ge-layers-box')
  const signs = page.getByTestId('ge-signs')
  const h0 = (await layersBox.boundingBox())!.height
  const list0 = (await signs.boundingBox())!.height

  // Drag the bar under the layers box up: the region list grows.
  const bar = (await page.getByTestId('ge-split-layers').boundingBox())!
  await page.mouse.move(bar.x + bar.width / 2, bar.y + bar.height / 2)
  await page.mouse.down()
  await page.mouse.move(bar.x + bar.width / 2, bar.y + bar.height / 2 - 60, { steps: 5 })
  await page.mouse.up()
  const h1 = (await layersBox.boundingBox())!.height
  expect(h1).toBeLessThan(h0 - 40)
  expect((await signs.boundingBox())!.height).toBeGreaterThan(list0 + 40)

  // Pick a region: the bar above its editor makes the editor smaller, so the list grows more.
  await page.getByTestId('ge-signs').locator('li').first().click()
  const editor = page.getByTestId('ge-sign-editor')
  await expect(editor).toBeVisible()
  const e0 = (await editor.boundingBox())!.height
  const bar2 = (await page.getByTestId('ge-split-sign-editor').boundingBox())!
  await page.mouse.move(bar2.x + bar2.width / 2, bar2.y + bar2.height / 2)
  await page.mouse.down()
  await page.mouse.move(bar2.x + bar2.width / 2, bar2.y + bar2.height / 2 + 80, { steps: 5 })
  await page.mouse.up()
  expect((await editor.boundingBox())!.height).toBeLessThan(e0 - 50)

  // Reload: the sizes are kept.
  await page.reload()
  await expect(layersBox).toBeVisible()
  expect(Math.abs((await layersBox.boundingBox())!.height - h1)).toBeLessThan(2)

  // Double-click the bar: back to the default size.
  await page.getByTestId('ge-split-layers').dblclick()
  expect(Math.abs((await layersBox.boundingBox())!.height - h0)).toBeLessThan(2)
})
