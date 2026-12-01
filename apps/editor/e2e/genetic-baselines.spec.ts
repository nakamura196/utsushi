import { test, expect } from '@playwright/test'
import fs from 'node:fs'
import path from 'node:path'

// End-to-end test for baselines and typeset view (docs/plans/genetic-baselines.md).
// Runs locally against mocked /api/auth and /api/gh routes so no GitHub token is
// needed. Pass BASELINE_SHOTS=<dir> to save screenshots for visual inspection.

const OWNER = 'demo'
const REPO = 'rousseau'
const BOOK = 'ms225'
const PAGE_PATH = `${BOOK}/f001r.xml`
const IMAGE_URL = 'https://mock.local/f001r.svg'

const MANUSCRIPT_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="900" height="600" viewBox="0 0 900 600">
  <rect width="900" height="600" fill="#f7f1e3"/>
  <rect x="24" y="24" width="852" height="552" fill="none" stroke="#d8ccb4" stroke-width="2"/>
  <g font-family="Georgia, serif" font-style="italic" fill="#4a3b2c" opacity="0.85">
    <text x="90" y="192" font-size="38">rien</text>
    <text x="215" y="190" font-size="34">de</text>
    <text x="295" y="194" font-size="40">plus</text>
    <text x="430" y="191" font-size="36">vrai</text>
    <line x1="290" y1="180" x2="395" y2="178" stroke="#6b2c2c" stroke-width="3"/>
    <text x="295" y="132" font-size="28" fill="#2c4a6b">juste</text>
    <text x="90" y="315" font-size="38">dans</text>
    <text x="225" y="318" font-size="36">tout</text>
    <text x="340" y="314" font-size="38">cela</text>
  </g>
</svg>`

const INITIAL_XML = `<?xml version="1.0" encoding="UTF-8"?>
<TEI xmlns="http://www.tei-c.org/ns/1.0">
  <teiHeader>
    <fileDesc>
      <titleStmt>
        <title>Ms. fr. 225, f. 1r</title>
      </titleStmt>
      <publicationStmt>
        <authority>GE Editor</authority>
        <idno type="ge-editor">${BOOK}/f001r</idno>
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
        <rendition xml:id="r_L_2" scheme="css">color: #4363d8</rendition>
      </tagsDecl>
    </encodingDesc>
    <profileDesc>
      <creation>
        <listChange ordered="true">
          <change xml:id="ch_L_1" n="First draft"/>
          <change xml:id="ch_L_2" n="Revision"/>
        </listChange>
      </creation>
    </profileDesc>
  </teiHeader>
  <facsimile>
    <surface ulx="0" uly="0" lrx="900" lry="600">
      <graphic url="${IMAGE_URL}"/>
      <zone type="layer" xml:id="L_1" n="First draft" change="#ch_L_1" rendition="#r_L_1">
        <zone type="sign" xml:id="z_rien" ulx="84" uly="156" lrx="184" lry="202">
          <seg>rien</seg>
        </zone>
        <zone type="sign" xml:id="z_de" ulx="210" uly="158" lrx="270" lry="200">
          <seg>de</seg>
        </zone>
        <zone type="sign" xml:id="z_plus" ulx="290" uly="154" lrx="395" lry="206">
          <seg>plus</seg>
        </zone>
        <zone type="sign" subtype="polyline" xml:id="z_strike">
          <path points="290,180 395,178"/>
          <seg type="label">line_strike</seg>
        </zone>
        <zone type="sign" xml:id="z_dans" ulx="84" uly="278" lrx="195" lry="326">
          <seg>dans</seg>
        </zone>
        <zone type="sign" xml:id="z_tout" ulx="220" uly="282" lrx="315" lry="326">
          <seg>tout</seg>
        </zone>
        <zone type="sign" xml:id="z_cela" ulx="335" uly="278" lrx="430" lry="324">
          <seg>cela</seg>
        </zone>
      </zone>
      <zone type="layer" xml:id="L_2" n="Revision" change="#ch_L_2" rendition="#r_L_2">
        <zone type="sign" xml:id="z_vrai" ulx="424" uly="156" lrx="515" lry="200">
          <seg>vrai</seg>
        </zone>
        <zone type="sign" xml:id="z_juste" ulx="290" uly="102" lrx="380" lry="140">
          <seg>juste</seg>
        </zone>
      </zone>
    </surface>
  </facsimile>
</TEI>
`

const b64 = (s: string) => Buffer.from(s, 'utf8').toString('base64')

test('baselines, membership, typeset view, overlap flag, undo and save', async ({ page }) => {
  const shotDir = process.env.BASELINE_SHOTS
  if (shotDir) fs.mkdirSync(shotDir, { recursive: true })
  const shot = async (name: string) => {
    if (shotDir) await page.screenshot({ path: path.join(shotDir, name) })
  }

  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))

  let storedXml = INITIAL_XML
  let storedSha = 'sha-1'
  let saveCount = 0

  await page.route('**/api/auth/session', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ user: { login: 'tester', name: 'Tester', email: null, image: null } }),
    }),
  )

  await page.route(IMAGE_URL, (route) =>
    route.fulfill({ status: 200, contentType: 'image/svg+xml', body: MANUSCRIPT_SVG }),
  )

  await page.route(`**/api/gh/repos/${OWNER}/${REPO}**`, async (route) => {
    const req = route.request()
    const url = new URL(req.url())
    const p = decodeURIComponent(url.pathname)
    const base = `/api/gh/repos/${OWNER}/${REPO}`
    const rel = p.startsWith(base) ? p.slice(base.length) : p

    if (rel === '' || rel === '/') {
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ default_branch: 'main' }) })
    }
    if (rel === '/git/ref/heads/main' || rel === '/git/refs/heads/main') {
      if (req.method() === 'PATCH') {
        const body = req.postDataJSON() as { sha: string }
        storedSha = body.sha
      }
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ ref: 'refs/heads/main', object: { sha: storedSha } }),
      })
    }
    if (rel.startsWith('/git/commits/')) {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ sha: storedSha, tree: { sha: 'tree-1' } }),
      })
    }
    if (rel === '/git/blobs' && req.method() === 'POST') {
      const body = req.postDataJSON() as { content: string; encoding?: string }
      storedXml = body.encoding === 'base64' ? Buffer.from(body.content, 'base64').toString('utf8') : body.content
      saveCount += 1
      return route.fulfill({ status: 201, contentType: 'application/json', body: JSON.stringify({ sha: `blob-${saveCount}` }) })
    }
    if (rel === '/git/trees' && req.method() === 'POST') {
      const body = req.postDataJSON() as { tree?: { path?: string; content?: string }[] }
      const entry = body.tree?.find((t) => t.path === PAGE_PATH && typeof t.content === 'string')
      if (entry?.content !== undefined) {
        storedXml = entry.content
        saveCount += 1
      }
      return route.fulfill({ status: 201, contentType: 'application/json', body: JSON.stringify({ sha: `tree-${saveCount + 1}` }) })
    }
    if (rel === '/git/commits' && req.method() === 'POST') {
      return route.fulfill({ status: 201, contentType: 'application/json', body: JSON.stringify({ sha: `commit-${saveCount + 1}` }) })
    }
    if (rel === '/contents/.tei-editor.json') {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          type: 'file',
          encoding: 'base64',
          sha: 'cfg-1',
          content: b64(JSON.stringify({ mode: 'genetic', profile: 'ge-v2' })),
        }),
      })
    }
    if (rel === `/contents/${PAGE_PATH}`) {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          type: 'file',
          encoding: 'base64',
          sha: storedSha,
          content: b64(storedXml),
        }),
      })
    }
    return route.fulfill({ status: 404, contentType: 'application/json', body: JSON.stringify({ message: `Not Found: ${rel}` }) })
  })

  const openPage = (locale: 'ja' | 'en') =>
    page.goto(`/${locale}/editor?${new URLSearchParams({ gh_owner: OWNER, gh_repo: REPO, gh_path: PAGE_PATH })}`)

  await openPage('ja')
  await expect(page.getByRole('heading', { name: 'Ms. fr. 225, f. 1r' })).toBeVisible()
  await expect(page.getByTestId('ge-read-only')).toHaveCount(0)

  const overlay = page.getByTestId('ge-overlay')
  await expect(overlay.locator('rect, polyline')).toHaveCount(9)

  // Wait for OpenSeadragon viewport to settle before coordinate-based drags.
  let box = await overlay.boundingBox()
  const settle = () =>
    expect
      .poll(async () => {
        const prev = box
        box = await overlay.boundingBox()
        return Boolean(prev && box && Math.abs(prev.x - box.x) + Math.abs(prev.width - box.width) < 0.5)
      })
      .toBe(true)
  await settle()

  const xy = (x: number, y: number) => [box!.x + (x / 900) * box!.width, box!.y + (y / 600) * box!.height] as const
  const dragFrom = async (a: [number, number], b: [number, number]) => {
    await page.mouse.move(...xy(...a))
    await page.mouse.down()
    await page.mouse.move(...xy(...b), { steps: 10 })
    await page.mouse.up()
  }

  // 1. Draw baseline 1 across both layers (First draft + Revision); label sign z_strike must NOT be included.
  await page.getByTestId('ge-tool-baseline').click()
  await expect(page.getByTestId('ge-viewer')).toHaveAttribute('data-tool', 'baseline')
  await dragFrom([70, 198], [540, 198])

  await expect(page.getByTestId('ge-lines-panel')).toBeVisible()
  await expect(page.getByTestId('ge-line-row')).toHaveCount(1)
  const words1 = page.getByTestId('ge-line-words').locator('li')
  await expect(words1).toHaveCount(4)
  await expect(words1.nth(0)).toContainText('rien')
  await expect(words1.nth(1)).toContainText('de')
  await expect(words1.nth(2)).toContainText('plus')
  await expect(words1.nth(3)).toContainText('vrai')

  // 2. Draw interlinear baseline above "plus" for "juste" and a second main baseline for "dans tout cela".
  await dragFrom([280, 136], [400, 136])
  await dragFrom([70, 322], [450, 322])
  await expect(page.getByTestId('ge-line-row')).toHaveCount(3)

  // Renumber top-to-bottom (interlinear becomes 1, main line 1 becomes 2, main line 2 becomes 3).
  await page.getByTestId('ge-lines-renumber').click()
  await expect(page.getByTestId('ge-line-row').nth(0)).toContainText('行 1')
  await expect(page.getByTestId('ge-line-row').nth(1)).toContainText('行 2')
  await expect(page.getByTestId('ge-line-row').nth(2)).toContainText('行 3')

  // Select the interlinear line (line 1) and give it a smaller font size (26px).
  await page.getByTestId('ge-line-row').nth(0).getByRole('button').click()
  await page.getByTestId('ge-line-font-size').fill('26')
  // Set page default font size to 38px.
  await page.getByTestId('ge-page-font-size').fill('38')

  await shot('01-baselines-panel-ja.png')

  // 3. Switch to Select tool and toggle Typeset view ON.
  await page.getByTestId('ge-tool-select').click()
  await page.getByTestId('ge-toggle-typeset').click()
  await expect(page.getByTestId('ge-viewer')).toHaveAttribute('data-typeset', 'true')
  const typesetWords = page.getByTestId('ge-typeset-word')
  await expect(typesetWords).toHaveCount(8)

  // Verify roman font (no textLength stretching).
  const textLengths = await page
    .locator('[data-testid="ge-typeset-word"] text')
    .evaluateAll((els) => els.map((e) => e.getAttribute('textLength')))
  expect(textLengths.every((v) => v === null)).toBe(true)

  await shot('02-typeset-view-ja.png')

  // 4. Drag "de" left over "rien" in typeset view -> overlap flag appears (no automatic shifting).
  await page.getByTestId('ge-line-row').nth(1).getByRole('button').click()
  await dragFrom([230, 185], [140, 185])
  await expect(page.locator('[data-testid="ge-typeset-word"][data-sign="z_de"]')).toHaveAttribute('data-overlap', 'true')
  await expect(page.locator('[data-testid="ge-typeset-word"][data-sign="z_rien"]')).toHaveAttribute('data-overlap', 'true')
  await expect(page.getByTestId('ge-line-overlap-badge')).toBeVisible()

  // Select "de" in the line words list to show its word typeset settings.
  await page.locator('[data-word="z_de"] button').first().click()
  await expect(page.getByTestId('ge-word-reset-x')).toBeVisible()

  await shot('03-typeset-overlap-ja.png')

  // Reset position clears ulx and removes the overlap warning.
  await page.getByTestId('ge-word-reset-x').click()
  await expect(page.getByTestId('ge-line-overlap-badge')).toHaveCount(0)
  await expect(page.getByTestId('ge-word-reset-x')).toHaveCount(0)

  // Drag line 2's baseline down by ~12px and verify baseline y moves.
  await settle()
  await dragFrom([200, 198], [200, 210])

  // 5. Shift-click on "de" (which is in view after focusing it) removes it from line 2; Shift-click again adds it back.
  await settle()
  await page.keyboard.down('Shift')
  await page.mouse.click(...xy(235, 178))
  await page.keyboard.up('Shift')
  await expect(page.getByTestId('ge-line-words').locator('li')).toHaveCount(3)
  await page.keyboard.down('Shift')
  await page.mouse.click(...xy(235, 178))
  await page.keyboard.up('Shift')
  await expect(page.getByTestId('ge-line-words').locator('li')).toHaveCount(4)

  // Set per-word font size on "de" (30px).
  await page.locator('[data-word="z_de"] button').first().click()
  await page.getByTestId('ge-word-font-size').fill('30')

  // Turning a sign into a label removes it from its line; undo restores both.
  await page.getByTestId('ge-tab-layers').click()
  await page.getByTestId('ge-sign-is-label').check()
  await page.getByTestId('ge-tab-lines').click()
  await expect(page.getByTestId('ge-line-words').locator('li')).toHaveCount(3)
  await page.getByTestId('ge-undo').click()
  await expect(page.getByTestId('ge-line-words').locator('li')).toHaveCount(4)

  // 6. Hiding Revision layer hides "vrai" and "juste" in typeset view too.
  await page.getByTestId('ge-tab-layers').click()
  await page.getByTestId('ge-layer').nth(1).getByRole('checkbox').uncheck()
  await expect(page.getByTestId('ge-typeset-word')).toHaveCount(6)
  await page.getByTestId('ge-layer').nth(1).getByRole('checkbox').check()
  await expect(page.getByTestId('ge-typeset-word')).toHaveCount(8)

  // Batch operations: check two signs, add a tag, move to Revision, then undo both.
  await page.getByTestId('ge-layer').nth(0).getByRole('button').click()
  const checks = page.getByTestId('ge-sign-check')
  await checks.nth(0).check()
  await checks.nth(1).check()
  await expect(page.getByTestId('ge-batch-bar')).toBeVisible()
  await page.getByTestId('ge-batch-tag-input').fill('#F')
  await page.getByTestId('ge-batch-tag-apply').click()
  await expect(page.getByTestId('ge-signs')).toContainText('#F')
  await page.getByTestId('ge-undo').click()

  // Opacity slider & XML download button are present and usable.
  await expect(page.getByTestId('ge-opacity-slider')).toBeVisible()
  await expect(page.getByTestId('ge-download-xml')).toBeVisible()

  // 7. Delete a line and undo brings it back.
  await page.getByTestId('ge-tab-lines').click()
  await page.getByTestId('ge-line-delete').click()
  await expect(page.getByTestId('ge-line-row')).toHaveCount(2)
  await page.getByTestId('ge-undo').click()
  await expect(page.getByTestId('ge-line-row')).toHaveCount(3)

  // 8. Save and verify serialized TEI v2 XML + clean reload.
  await page.getByRole('button', { name: '保存', exact: true }).click()
  await expect(page.getByTestId('ge-save-status')).toHaveText('保存しました')
  expect(saveCount).toBe(1)
  expect(storedXml).toContain('version="2"')
  expect(storedXml).toContain('<rendition xml:id="ts_page" scheme="css">font-size: 38px</rendition>')
  expect(storedXml).toContain('<zone type="lines" rendition="#ts_page">')
  expect(storedXml).toContain('style="font-size: 26px"')
  expect(storedXml).toContain('<zone type="word" corresp="#z_de" style="font-size: 30px"/>')
  expect(storedXml).toMatch(/<zone type="line"[^>]*n="2">\s*<path type="baseline" points="\d+,2(?:0[5-9]|1[0-5]) \d+,2(?:0[5-9]|1[0-5])"\/>/)
  expect(storedXml).toContain('<seg type="label">line_strike</seg>')
  expect(storedXml).not.toContain('corresp="#z_strike"')

  // Reopen in English UI and verify it opens as editable with all 3 lines preserved.
  await openPage('en')
  await expect(page.getByRole('heading', { name: 'Ms. fr. 225, f. 1r' })).toBeVisible()
  await expect(page.getByTestId('ge-read-only')).toHaveCount(0)
  await page.getByTestId('ge-tab-lines').click()
  await expect(page.getByTestId('ge-line-row')).toHaveCount(3)
  await page.getByTestId('ge-toggle-typeset').click()
  await expect(page.getByTestId('ge-typeset-word')).toHaveCount(8)

  await shot('04-typeset-view-en.png')

  expect(errors).toEqual([])
})
