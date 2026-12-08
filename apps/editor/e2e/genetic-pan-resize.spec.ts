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

test('Space + drag and the Move tool move the image; a plain drag still draws', async ({ page }) => {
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

  // The Move tool (H): a drag moves the image.
  await page.keyboard.press('h')
  await expect(page.getByTestId('ge-viewer')).toHaveAttribute('data-tool', 'pan')
  const beforeMove = (await overlay.boundingBox())!
  await page.mouse.move(cx, cy)
  await page.mouse.down()
  await page.mouse.move(cx - 120, cy, { steps: 10 })
  await page.mouse.up()
  await expect.poll(async () => beforeMove.x - (await overlay.boundingBox())!.x).toBeGreaterThan(80)
  await expect(page.getByTestId('ge-line-row')).toHaveCount(1)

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

test.describe('tablet: pen and fingers', () => {
  test.use({ hasTouch: true })

  type TouchPoint = { x: number; y: number; id: number }

  test('after a pen is used, the pen draws and a finger moves the image', async ({ page }) => {
    const overlay = await openEditor(page)
    await page.getByTestId('ge-tool-baseline').click()
    await page.getByTestId('ge-tab-lines').click()
    const cdp = await page.context().newCDPSession(page)
    const viewer = (await page.getByTestId('ge-viewer').boundingBox())!
    const cx = viewer.x + viewer.width / 2
    const cy = viewer.y + viewer.height / 2

    // Pen: draws a baseline.
    const pen = (type: 'mousePressed' | 'mouseMoved' | 'mouseReleased', x: number, y: number) =>
      cdp.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1, pointerType: 'pen' })
    await pen('mouseMoved', cx - 120, cy)
    await pen('mousePressed', cx - 120, cy)
    for (let i = 1; i <= 10; i++) await pen('mouseMoved', cx - 120 + i * 20, cy)
    await pen('mouseReleased', cx + 80, cy)
    await expect(page.getByTestId('ge-line-row')).toHaveCount(1)

    // Finger: moves the image and draws nothing.
    const before = (await overlay.boundingBox())!
    const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', pts: TouchPoint[]) =>
      cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map((p) => ({ x: p.x, y: p.y, id: p.id })) })
    await touch('touchStart', [{ x: cx, y: cy, id: 1 }])
    for (let i = 1; i <= 10; i++) await touch('touchMove', [{ x: cx + i * 15, y: cy + i * 5, id: 1 }])
    await touch('touchEnd', [])
    await expect.poll(async () => (await overlay.boundingBox())!.x - before.x).toBeGreaterThan(80)
    await expect(page.getByTestId('ge-line-row')).toHaveCount(1)
  })

  test('two fingers drop the line the first finger began, and zoom or move the image', async ({ page }) => {
    const overlay = await openEditor(page)
    await page.getByTestId('ge-tool-baseline').click()
    await page.getByTestId('ge-tab-lines').click()
    const cdp = await page.context().newCDPSession(page)
    const viewer = (await page.getByTestId('ge-viewer').boundingBox())!
    const cx = viewer.x + viewer.width / 2
    const cy = viewer.y + viewer.height / 2
    const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', pts: TouchPoint[]) =>
      cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map((p) => ({ x: p.x, y: p.y, id: p.id })) })

    // Without a pen, one finger draws.
    await touch('touchStart', [{ x: cx - 100, y: cy, id: 1 }])
    for (let i = 1; i <= 8; i++) await touch('touchMove', [{ x: cx - 100 + i * 20, y: cy, id: 1 }])
    await touch('touchEnd', [])
    await expect(page.getByTestId('ge-line-row')).toHaveCount(1)

    // A second finger joins: no line is added, and the fingers spread to zoom in.
    const before = (await overlay.boundingBox())!
    await touch('touchStart', [{ x: cx - 20, y: cy, id: 1 }])
    await touch('touchMove', [{ x: cx - 10, y: cy, id: 1 }])
    await touch('touchStart', [{ x: cx - 10, y: cy, id: 1 }, { x: cx + 20, y: cy, id: 2 }])
    for (let i = 1; i <= 10; i++) {
      await touch('touchMove', [{ x: cx - 10 - i * 12, y: cy, id: 1 }, { x: cx + 20 + i * 12, y: cy, id: 2 }])
    }
    await touch('touchEnd', [])
    await expect.poll(async () => (await overlay.boundingBox())!.width - before.width).toBeGreaterThan(50)
    await expect(page.getByTestId('ge-line-row')).toHaveCount(1)
  })
})
