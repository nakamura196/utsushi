import { test, expect } from '@playwright/test'
import { seal } from '../worker/src/seal'
import { SESSION_COOKIE } from '../worker/src/app'

// Genetic editor, Stages 3a–3d (docs/plans/editor-modes.md), against real GitHub:
// put two pages into the throwaway BOOKS_REPO, open them, and check that layers
// and signs are shown, that picking works from the list and from the image, that
// editing a sign and saving writes the file, that a save stops when the file was
// changed on GitHub meanwhile, and that a page the model cannot hold is not saveable.
// The second test draws, reshapes and deletes signs, undoes and redoes, and saves.
// The third starts from a page without layers (as Stage 2 writes it), adds,
// renames, recolours, reorders and deletes layers, moves a sign between layers, and saves.
// The first test also sets the page status and checks the who-and-when record.
// Run with `pnpm smoke:genetic`. Each run adds one `smoke-genetic-<time>` folder.

const [OWNER, REPO] = (process.env.BOOKS_REPO ?? 'nakamura196/tei-iiif-editor-books-test').split('/')
const { SESSION_KEY, GH_TOKEN, GH_LOGIN } = process.env

test.skip(!SESSION_KEY || !GH_TOKEN, 'needs SESSION_KEY and GH_TOKEN (pnpm smoke:genetic)')
test.setTimeout(120_000)

// A 64×48 grey PNG (as in books.signed-in.spec.ts).
const TINY_PNG = 'iVBORw0KGgoAAAANSUhEUgAAAEAAAAAwCAAAAACEICPDAAAAJUlEQVR42u3MQREAAAwCIKMb3RD77SAA6VEEAoFAIBAIBALB12AwvgBbYhXmNQAAAABJRU5ErkJggg=='

const PAGE = `<?xml version="1.0" encoding="UTF-8"?>
<TEI xmlns="http://www.tei-c.org/ns/1.0">
  <teiHeader>
    <fileDesc>
      <titleStmt>
        <title>Smoke page</title>
      </titleStmt>
      <publicationStmt>
        <authority>GE Editor</authority>
        <idno type="ge-editor">smoke/p1</idno>
      </publicationStmt>
      <sourceDesc>
        <p>Transcribed in GE Editor.</p>
      </sourceDesc>
    </fileDesc>
    <encodingDesc>
      <appInfo>
        <application ident="ge-editor-tei-profile" version="1">
          <label>GE Editor TEI profile</label>
        </application>
      </appInfo>
      <tagsDecl>
        <rendition xml:id="r_L_a" scheme="css">color: #ff0000</rendition>
        <rendition xml:id="r_L_b" scheme="css">color: #0000ff</rendition>
      </tagsDecl>
    </encodingDesc>
    <profileDesc>
      <creation>
        <listChange ordered="true">
          <change xml:id="ch_L_a" n="First stage"/>
          <change xml:id="ch_L_b" n="Second stage"/>
          <change xml:id="ch_L_c" n=""/>
        </listChange>
      </creation>
    </profileDesc>
  </teiHeader>
  <facsimile>
    <surface ulx="0" uly="0" lrx="64" lry="48">
      <graphic url="images/p1.png"/>
      <zone type="layer" xml:id="L_a" n="First stage" change="#ch_L_a" rendition="#r_L_a">
        <zone type="sign" xml:id="z_1" ulx="4" uly="4" lrx="28" lry="20" ana="A">
          <seg>Je suis</seg>
        </zone>
        <note corresp="#z_1">a note</note>
        <zone type="sign" subtype="polygon" xml:id="z_2">
          <path points="36,4 60,4 60,20 36,20"/>
          <seg>né</seg>
        </zone>
      </zone>
      <zone type="layer" xml:id="L_b" n="Second stage" change="#ch_L_b" rendition="#r_L_b">
        <zone type="sign" subtype="freehand" xml:id="z_3">
          <path points="4,40 30,30 60,40"/>
          <seg>rature</seg>
        </zone>
      </zone>
      <zone type="layer" subtype="unlisted" xml:id="L_c" n="" change="#ch_L_c">
        <zone type="sign" xml:id="z_4" ulx="0" uly="0" lrx="2" lry="2">
          <seg>hidden</seg>
        </zone>
      </zone>
    </surface>
  </facsimile>
</TEI>
`

async function put(path: string, base64: string) {
  const res = await fetch(`https://api.github.com/repos/${OWNER}/${REPO}/contents/${path}`, {
    method: 'PUT',
    headers: { authorization: `Bearer ${GH_TOKEN}`, accept: 'application/vnd.github+json' },
    body: JSON.stringify({ message: `smoke: add ${path}`, content: base64 }),
  })
  if (!res.ok) throw new Error(`PUT ${path}: ${res.status} ${await res.text()}`)
}
const b64 = (s: string) => Buffer.from(s, 'utf8').toString('base64')

async function get(path: string): Promise<{ text: string; sha: string }> {
  const res = await fetch(`https://api.github.com/repos/${OWNER}/${REPO}/contents/${path}`, {
    headers: { authorization: `Bearer ${GH_TOKEN}`, accept: 'application/vnd.github+json' },
    cache: 'no-store',
  })
  if (!res.ok) throw new Error(`GET ${path}: ${res.status}`)
  const body = (await res.json()) as { content: string; sha: string }
  return { text: Buffer.from(body.content, 'base64').toString('utf8'), sha: body.sha }
}

// The editor looks for .tei-editor.json in the file's folder and each folder above it; a missing one is a 404.
const expected404 = (r: { status(): number; url(): string }) =>
  r.status() === 404 && decodeURIComponent(new URL(r.url()).pathname).endsWith('/.tei-editor.json')

test.beforeEach(async ({ context, baseURL }) => {
  const user = { login: GH_LOGIN ?? 'smoke', name: null, email: null, image: null }
  const value = await seal(SESSION_KEY!, SESSION_COOKIE, { token: GH_TOKEN!, user }, 600)
  await context.addCookies([
    { name: SESSION_COOKIE, value, url: new URL('/api', baseURL).href, httpOnly: true, secure: true, sameSite: 'Lax' },
  ])
})

test('open a page: layers, signs, picking, and a page that cannot be saved', async ({ page }) => {
  const failed: string[] = []
  page.on('response', (r) => {
    if (r.url().includes('/api/gh/') && r.status() >= 400 && !expected404(r)) failed.push(`${r.status()} ${r.request().method()} ${r.url()}`)
  })
  page.on('pageerror', (e) => failed.push(`pageerror ${e.message}`))
  const folder = `smoke-genetic-${Date.now()}`
  await put(`${folder}/images/p1.png`, TINY_PNG)
  await put(`${folder}/p1.xml`, b64(PAGE))
  await put(`${folder}/p2.xml`, b64(PAGE.replace('<facsimile>', '<!-- hand-made comment -->\n  <facsimile>')))

  const open = (name: string) =>
    page.goto(`/en/editor?${new URLSearchParams({ gh_owner: OWNER, gh_repo: REPO, gh_path: `${folder}/${name}.xml` })}`)

  await open('p1')
  await expect(page.getByRole('heading', { name: 'Smoke page' })).toBeVisible({ timeout: 30_000 })
  await expect(page.getByRole('button', { name: 'Save', exact: true })).toBeDisabled()
  await expect(page.getByText('3 layers, 4 signs')).toBeVisible()

  const layers = page.getByTestId('ge-layer')
  await expect(layers).toHaveCount(3)
  await expect(layers.nth(0).getByRole('checkbox')).toBeChecked()
  await expect(layers.nth(2).getByRole('checkbox')).not.toBeChecked() // unlisted: hidden at first
  await expect(layers.nth(2)).toContainText('not in the layer list')

  // The image (stored in the private repository) is shown with the visible signs over it.
  const overlay = page.getByTestId('ge-overlay')
  await expect(overlay.locator('rect, polygon, polyline')).toHaveCount(3, { timeout: 30_000 })

  // The first layer's signs, with tags and notes.
  const signs = page.getByTestId('ge-signs')
  await expect(signs.getByRole('button')).toHaveCount(2)
  await expect(signs).toContainText('Je suis')
  await expect(signs).toContainText('Note: a note')
  await expect(signs).toContainText('polygon')

  // Hiding a layer removes its shapes.
  await layers.nth(1).getByRole('checkbox').uncheck()
  await expect(overlay.locator('rect, polygon, polyline')).toHaveCount(2)
  await layers.nth(1).getByRole('checkbox').check()

  // Picking on the image: the second stage's line, then the polygon of the first stage.
  // Wait until OpenSeadragon's opening animation has settled, then measure.
  let box = await overlay.boundingBox()
  await expect
    .poll(async () => {
      const prev = box
      box = await overlay.boundingBox()
      return Boolean(prev && box && Math.abs(prev.x - box.x) + Math.abs(prev.width - box.width) < 0.5)
    })
    .toBe(true)
  const at = (x: number, y: number) => page.mouse.click(box!.x + (x / 64) * box!.width, box!.y + (y / 48) * box!.height)
  await at(30, 30)
  await expect(page.getByTestId('ge-signs')).toContainText('rature')
  await expect(page.getByRole('button', { name: /rature/ })).toHaveClass(/bg-\[var\(--ds-primary\)\]/)
  await at(48, 12)
  await expect(page.getByRole('button', { name: /né/ })).toHaveClass(/bg-\[var\(--ds-primary\)\]/)
  await at(1, 46) // nothing there
  await expect(page.getByRole('button', { name: /né/ })).not.toHaveClass(/bg-\[var\(--ds-primary\)\]/)

  // Picking in the list selects (and zooms to) the sign.
  await page.getByRole('button', { name: /Je suis/ }).click()
  await expect(page.getByRole('button', { name: /Je suis/ })).toHaveClass(/bg-\[var\(--ds-primary\)\]/)

  // --- Stage 3b: edit the picked sign and save.
  const editor = page.getByTestId('ge-sign-editor')
  await expect(editor).toContainText('Sign 1')
  await page.getByTestId('ge-sign-text').fill('Je suis né')
  await page.getByTestId('ge-sign-tags').fill('A  B ')
  await editor.getByRole('button', { name: 'Add a note' }).click()
  await editor.getByLabel('Note 2').fill('second <note> & more')
  await editor.getByRole('button', { name: 'Move down' }).click()
  await expect(editor).toContainText('Sign 2')
  await expect(page.getByTestId('ge-save-status')).toHaveText('Unsaved changes')
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(page.getByTestId('ge-save-status')).toHaveText('Saved', { timeout: 30_000 })

  const written = (await get(`${folder}/p1.xml`)).text
  expect(written).toContain('<zone type="sign" xml:id="z_1" ulx="4" uly="4" lrx="28" lry="20" ana="A B">')
  expect(written).toContain('<seg>Je suis né</seg>')
  expect(written).toContain('<note corresp="#z_1">second &lt;note&gt; &amp; more</note>')
  expect(written.indexOf('xml:id="z_2"')).toBeLessThan(written.indexOf('xml:id="z_1"'))
  expect(written).toMatch(/<change type="modified" when="\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ"\/>/)
  // Everything else is as it was.
  expect(written).toContain('<seg>rature</seg>')
  expect(written).toContain('<zone type="layer" subtype="unlisted" xml:id="L_c" n="" change="#ch_L_c">')

  // A second save after the first goes on top of it (the base moved with the save).
  await page.getByTestId('ge-sign-text').fill('Je suis né !')
  await page.keyboard.press('ControlOrMeta+s')
  await expect(page.getByTestId('ge-save-status')).toHaveText('Saved', { timeout: 30_000 })
  expect((await get(`${folder}/p1.xml`)).text).toContain('<seg>Je suis né !</seg>')

  // Changing the page status adds a record of who and when (docs/plans/workflow-status.md (b)); a text-only save does not.
  expect((await get(`${folder}/p1.xml`)).text).not.toContain('type="status"')
  await page.getByTestId('ge-page-status').selectOption('done')
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(page.getByTestId('ge-save-status')).toHaveText('Saved', { timeout: 30_000 })
  const login = GH_LOGIN ?? 'smoke'
  const record = new RegExp(`<change type="status" status="done" when="[0-9T:-]+Z" who="https://github.com/${login}"/>`)
  expect((await get(`${folder}/p1.xml`)).text).toMatch(record)
  await expect(page.getByTestId('status-change')).toContainText(login)
  // A second change adds a second record in front of the first, which stays; changing back adds a third.
  const records = async () => ((await get(`${folder}/p1.xml`)).text.match(/type="status"/g) ?? []).length
  expect(await records()).toBe(1)
  await page.getByTestId('ge-page-status').selectOption('in-progress')
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect.poll(records, { timeout: 30_000 }).toBe(2)
  const twice = (await get(`${folder}/p1.xml`)).text
  expect(twice.indexOf('status="in-progress" when')).toBeLessThan(twice.indexOf('status="done" when'))
  await page.getByTestId('ge-page-status').selectOption('done')
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect.poll(records, { timeout: 30_000 }).toBe(3)
  await page.getByTestId('status-history-button').click()
  await expect(page.getByTestId('status-history-list').locator('li')).toHaveCount(3)
  await page.keyboard.press('Escape')

  // A page with a comment opens, but is marked as not saveable, and cannot be edited.
  await open('p2')
  await expect(page.getByTestId('ge-read-only')).toBeVisible({ timeout: 30_000 })
  await expect(page.getByRole('button', { name: 'Save', exact: true })).toHaveCount(0)
  await page.getByText('Where the file differs').click()
  await expect(page.getByTestId('ge-read-only')).toContainText('hand-made comment')
  await page.getByRole('button', { name: /Je suis/ }).click()
  await expect(page.getByTestId('ge-sign-text')).toBeDisabled()

  // --- Someone else saves p1 while it is open here: our save stops and writes nothing.
  await open('p1')
  await expect(page.getByRole('heading', { name: 'Smoke page' })).toBeVisible({ timeout: 30_000 })
  const before = await get(`${folder}/p1.xml`)
  const theirs = before.text.replace('<seg>rature</seg>', '<seg>rature (theirs)</seg>')
  const res = await fetch(`https://api.github.com/repos/${OWNER}/${REPO}/contents/${folder}/p1.xml`, {
    method: 'PUT',
    headers: { authorization: `Bearer ${GH_TOKEN}`, accept: 'application/vnd.github+json' },
    body: JSON.stringify({ message: 'smoke: someone else edits p1', content: b64(theirs), sha: before.sha }),
  })
  expect(res.ok).toBe(true)
  await page.getByRole('button', { name: /Je suis né !/ }).click()
  await page.getByTestId('ge-sign-text').fill('mine')
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(page.getByTestId('ge-save-error')).toContainText('was changed on GitHub', { timeout: 30_000 })
  await expect(page.getByTestId('ge-save-status')).toHaveText('Unsaved changes')
  expect((await get(`${folder}/p1.xml`)).text).toBe(theirs)

  // "Discard changes" (after confirming) puts the sign back as it was opened.
  await page.getByTestId('ge-sign-tags').fill('X')
  page.once('dialog', (d) => d.accept())
  await page.getByRole('button', { name: 'Discard changes' }).click()
  await expect(page.getByTestId('ge-sign-text')).toHaveValue('Je suis né !')
  await expect(page.getByTestId('ge-sign-tags')).toHaveValue('A B')
  await expect(page.getByRole('button', { name: 'Save', exact: true })).toBeDisabled()

  expect(failed).toEqual([])
})

test('draw, reshape and delete signs; undo and redo; save', async ({ page }) => {
  const failed: string[] = []
  page.on('response', (r) => {
    if (r.url().includes('/api/gh/') && r.status() >= 400 && !expected404(r)) failed.push(`${r.status()} ${r.request().method()} ${r.url()}`)
  })
  page.on('pageerror', (e) => failed.push(`pageerror ${e.message}`))
  const folder = `smoke-genetic-draw-${Date.now()}`
  await put(`${folder}/images/p1.png`, TINY_PNG)
  await put(`${folder}/p1.xml`, b64(PAGE))
  const open = () =>
    page.goto(`/en/editor?${new URLSearchParams({ gh_owner: OWNER, gh_repo: REPO, gh_path: `${folder}/p1.xml` })}`)

  await open()
  await expect(page.getByRole('heading', { name: 'Smoke page' })).toBeVisible({ timeout: 30_000 })
  const overlay = page.getByTestId('ge-overlay')
  await expect(overlay.locator('rect, polygon, polyline')).toHaveCount(3, { timeout: 30_000 })
  let box = await overlay.boundingBox()
  // Wait until the image stands still (opening animation, zoom to a picked sign), then measure.
  const settle = () =>
    expect
      .poll(async () => {
        const prev = box
        box = await overlay.boundingBox()
        return Boolean(prev && box && Math.abs(prev.x - box.x) + Math.abs(prev.width - box.width) < 0.5)
      })
      .toBe(true)
  await settle()
  const toolbarHeight = (await page.getByTestId('ge-toolbar').boundingBox())!.height
  const xy = (x: number, y: number) => [box!.x + (x / 64) * box!.width, box!.y + (y / 48) * box!.height] as const
  const click = (x: number, y: number) => page.mouse.click(...xy(x, y))
  const dragFrom = async (a: [number, number], b: [number, number]) => {
    await page.mouse.move(...xy(...a))
    await page.mouse.down()
    await page.mouse.move(...xy(...b), { steps: 8 })
    await page.mouse.up()
  }
  const signs = page.getByTestId('ge-signs').getByRole('button')
  const editor = page.getByTestId('ge-sign-editor')

  // A rectangle goes to the end of the listed layer (First stage) and is picked, ready for its text.
  await page.getByTestId('ge-tool-rect').click()
  await expect(page.getByTestId('ge-viewer')).toHaveAttribute('data-tool', 'rect')
  // Switching tools must not move the image (a wrapping hint once did).
  expect((await page.getByTestId('ge-toolbar').boundingBox())!.height).toBe(toolbarHeight)
  // …nor make the image wider than its column (a long one-line hint once did).
  const viewerBox = (await page.getByTestId('ge-viewer').boundingBox())!
  expect(viewerBox.x).toBeGreaterThanOrEqual(0)
  expect(viewerBox.x + viewerBox.width).toBeLessThanOrEqual((await page.getByTestId('ge-signs').boundingBox())!.x)
  await settle()
  await dragFrom([40, 26], [60, 44])
  await expect(signs).toHaveCount(3)
  await expect(editor).toContainText('Sign 3')
  await page.getByTestId('ge-sign-text').fill('drawn')
  
  // A polygon: three points, then the first point again.
  await page.getByTestId('ge-tool-polygon').click()
    await click(5, 24)
  await click(20, 24)
    await click(12, 34)
  await expect(page.getByTestId('ge-pending')).toBeVisible()
    await click(5, 24)
  await expect(signs).toHaveCount(4)
  await expect(page.getByTestId('ge-pending')).toHaveCount(0)
  
  // A line: two points and Enter.
  await page.getByTestId('ge-tool-polyline').click()
  await click(30, 22)
  await click(38, 22)
  await page.keyboard.press('Enter')
  await expect(signs).toHaveCount(5)

  // Reshape: pick the first rectangle and drag its lower-right corner.
  await page.getByTestId('ge-tool-select').click()
  await click(16, 12)
  await expect(editor).toContainText('Sign 1')
  await expect(page.getByTestId('ge-handle')).toHaveCount(8)
  // SMOKE_SHOT=<dir> keeps a picture of the toolbar and the handles, for looking at by eye.
  if (process.env.SMOKE_SHOT) await page.screenshot({ path: `${process.env.SMOKE_SHOT}/genetic-handles.png` })
  await dragFrom([28, 20], [32, 22])

  // Delete the polygon z_2 with the Delete key; undo brings it back, redo removes it again.
  await click(48, 12)
  await expect(editor).toContainText('Sign 2')
  await page.keyboard.press('Delete')
  await expect(signs).toHaveCount(4)
  await page.getByTestId('ge-undo').click()
  await expect(signs).toHaveCount(5)
  await page.keyboard.press('ControlOrMeta+Shift+z')
  await expect(signs).toHaveCount(4)

  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(page.getByTestId('ge-save-status')).toHaveText('Saved', { timeout: 30_000 })
  const written = (await get(`${folder}/p1.xml`)).text
  expect(written).toContain('<zone type="sign" xml:id="z_1" ulx="4" uly="4" lrx="32" lry="22" ana="A">')
  expect(written).not.toContain('xml:id="z_2"')
  expect(written).toMatch(/<zone type="sign" xml:id="z_[a-z0-9]{8}" ulx="40" uly="26" lrx="60" lry="44">\s*<seg>drawn<\/seg>/)
  expect(written).toMatch(/<zone type="sign" subtype="polygon" xml:id="z_[a-z0-9]{8}">\s*<path points="5,24 20,24 12,34"\/>/)
  expect(written).toMatch(/<zone type="sign" subtype="polyline" xml:id="z_[a-z0-9]{8}">\s*<path points="30,22 38,22"\/>/)
  // The new signs are at the end of the First stage, before the Second stage layer.
  expect(written.indexOf('subtype="polyline"')).toBeLessThan(written.indexOf('xml:id="L_b"'))

  // The saved file opens again as an editable page with the same signs.
  await open()
  await expect(page.getByText('3 layers, 6 signs')).toBeVisible({ timeout: 30_000 })
  await expect(page.getByTestId('ge-read-only')).toHaveCount(0)

  expect(failed).toEqual([])
})

// A page as Stage 2 writes it: no layers, so no tagsDecl, profileDesc or layer zones.
const EMPTY_PAGE = PAGE.replace(/\n      <tagsDecl>[\s\S]*?<\/tagsDecl>/, '')
  .replace(/\n    <profileDesc>[\s\S]*?<\/profileDesc>/, '')
  .replace(/\n      <zone type="layer"[\s\S]*<\/zone>(?=\n    <\/surface>)/, '')

test('layers: add, rename, recolour, reorder, delete; move a sign to another layer; save', async ({ page }) => {
  expect(EMPTY_PAGE).not.toContain('zone')
  expect(EMPTY_PAGE).not.toContain('listChange')
  const failed: string[] = []
  page.on('response', (r) => {
    if (r.url().includes('/api/gh/') && r.status() >= 400 && !expected404(r)) failed.push(`${r.status()} ${r.request().method()} ${r.url()}`)
  })
  page.on('pageerror', (e) => failed.push(`pageerror ${e.message}`))
  const folder = `smoke-genetic-layers-${Date.now()}`
  await put(`${folder}/images/p1.png`, TINY_PNG)
  await put(`${folder}/p1.xml`, b64(EMPTY_PAGE))
  const open = () =>
    page.goto(`/en/editor?${new URLSearchParams({ gh_owner: OWNER, gh_repo: REPO, gh_path: `${folder}/p1.xml` })}`)

  await open()
  await expect(page.getByRole('heading', { name: 'Smoke page' })).toBeVisible({ timeout: 30_000 })
  await expect(page.getByText('This page has no layers yet.')).toBeVisible()
  await expect(page.getByTestId('ge-read-only')).toHaveCount(0)
  await expect(page.getByTestId('ge-tool-rect')).toBeDisabled()

  const layers = page.getByTestId('ge-layer')
  const layerEditor = page.getByTestId('ge-layer-editor')
  await page.getByTestId('ge-layer-add').click()
  await expect(layers).toHaveCount(1)
  await expect(layers.first()).toContainText('Layer 1')
  await expect(page.getByTestId('ge-tool-rect')).toBeEnabled()
  // Typed with spaces inside the name; the ends are trimmed when written.
  await page.getByTestId('ge-layer-name').fill('Ink stage ')
  await page.getByTestId('ge-layer-color').fill('#123456')
  await expect(layers.first()).toContainText('Ink stage')

  await page.getByTestId('ge-layer-add').click()
  await expect(layers).toHaveCount(2)
  await expect(layerEditor).toContainText('Layer 2')
  await page.getByTestId('ge-layer-name').fill('Pencil')

  // Draw a rectangle into Pencil (the active layer).
  const overlay = page.getByTestId('ge-overlay')
  let box = await overlay.boundingBox()
  await expect
    .poll(async () => {
      const prev = box
      box = await overlay.boundingBox()
      return Boolean(prev && box && Math.abs(prev.x - box.x) + Math.abs(prev.width - box.width) < 0.5)
    })
    .toBe(true)
  const xy = (x: number, y: number) => [box!.x + (x / 64) * box!.width, box!.y + (y / 48) * box!.height] as const
  await page.getByTestId('ge-tool-rect').click()
  await page.mouse.move(...xy(10, 10))
  await page.mouse.down()
  await page.mouse.move(...xy(30, 30), { steps: 8 })
  await page.mouse.up()
  await expect(page.getByTestId('ge-signs').getByRole('button')).toHaveCount(1)
  await page.getByTestId('ge-sign-text').fill('moved')
  await expect(page.getByTestId('ge-layer-delete')).toBeDisabled()

  // Move the sign to Ink stage: the list now shows Ink stage, with the sign in it.
  await page.getByTestId('ge-sign-layer').selectOption({ label: 'Ink stage' })
  await expect(page.getByRole('heading', { name: 'Signs in Ink stage' })).toBeVisible()
  await expect(page.getByTestId('ge-signs').getByRole('button')).toHaveCount(1)
  await expect(layers.nth(0)).toContainText('1')
  await expect(layers.nth(1)).toContainText('0')

  // Pencil, now empty, goes up to be the first writing stage.
  await layers.nth(1).getByRole('button').click()
  await expect(layerEditor).toContainText('Layer 2')
  await page.getByTestId('ge-layer-up').click()
  await expect(layers.nth(0)).toContainText('Pencil')
  await expect(layerEditor).toContainText('Layer 1')
  await expect(page.getByTestId('ge-layer-up')).toBeDisabled()

  // A third layer, deleted again; undo brings it back, redo removes it.
  await page.getByTestId('ge-layer-add').click()
  await expect(layers).toHaveCount(3)
  await page.getByTestId('ge-layer-delete').click()
  await expect(layers).toHaveCount(2)
  await page.getByTestId('ge-undo').click()
  await expect(layers).toHaveCount(3)
  await page.getByTestId('ge-redo').click()
  await expect(layers).toHaveCount(2)

  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(page.getByTestId('ge-save-status')).toHaveText('Saved', { timeout: 30_000 })
  const written = (await get(`${folder}/p1.xml`)).text
  const ids = [...written.matchAll(/<zone type="layer" xml:id="(L_[^"]+)" n="([^"]*)"/g)].map((m) => [m[1], m[2]])
  expect(ids.map((x) => x[1])).toEqual(['Pencil', 'Ink stage'])
  const [[pencil], [ink]] = ids
  // The writing stages follow the layer order and names.
  expect(written).toMatch(
    new RegExp(`<listChange ordered="true">\\s*<change xml:id="ch_${pencil}" n="Pencil"/>\\s*<change xml:id="ch_${ink}" n="Ink stage"/>\\s*</listChange>`),
  )
  expect(written).toContain(`<rendition xml:id="r_${ink}" scheme="css">color: #123456</rendition>`)
  expect(written).toContain(`<zone type="layer" xml:id="${pencil}" n="Pencil" change="#ch_${pencil}" rendition="#r_${pencil}"/>`)
  expect(written).toMatch(
    new RegExp(`<zone type="layer" xml:id="${ink}"[^>]*>\\s*<zone type="sign" xml:id="z_[a-z0-9]{8}" ulx="10" uly="10" lrx="30" lry="30">\\s*<seg>moved</seg>`),
  )
  expect(written.match(/type="layer"/g)).toHaveLength(2)

  await open()
  await expect(page.getByText('2 layers, 1 signs')).toBeVisible({ timeout: 30_000 })
  await expect(page.getByTestId('ge-read-only')).toHaveCount(0)
  if (process.env.SMOKE_SHOT) {
    await layers.nth(1).getByRole('button').click()
    await expect(page.getByTestId('ge-overlay').locator('rect')).toHaveCount(1)
    await page.screenshot({ path: `${process.env.SMOKE_SHOT}/genetic-layers.png` })
  }

  expect(failed).toEqual([])
})
