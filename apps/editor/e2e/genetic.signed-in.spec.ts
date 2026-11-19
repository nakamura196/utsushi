import { test, expect } from '@playwright/test'
import { seal } from '../worker/src/seal'
import { SESSION_COOKIE } from '../worker/src/app'

// Genetic editor, Stages 3a and 3b (docs/plans/editor-modes.md), against real GitHub:
// put two pages into the throwaway BOOKS_REPO, open them, and check that layers
// and signs are shown, that picking works from the list and from the image, that
// editing a sign and saving writes the file, that a save stops when the file was
// changed on GitHub meanwhile, and that a page the model cannot hold is not saveable.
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
    if (r.url().includes('/api/gh/') && r.status() >= 400) failed.push(`${r.status()} ${r.request().method()} ${r.url()}`)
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
