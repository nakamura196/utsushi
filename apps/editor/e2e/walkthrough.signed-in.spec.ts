import { test, expect, type Page } from '@playwright/test'
import { mkdirSync } from 'node:fs'
import { seal } from '../worker/src/seal'
import { SESSION_COOKIE } from '../worker/src/app'

// Screenshots for docs/walkthrough/genetic (a step-by-step guide to the book view and
// the genetic editor), taken in the Japanese UI against real GitHub.
// Not part of `pnpm e2e`. Run with:
//   SMOKE_SPEC=e2e/walkthrough.signed-in.spec.ts zsh worker/scripts/browser-smoke.zsh
// Writes to WALK_REPO, a throwaway private repository whose `.tei-editor.json` says
// {"mode": "genetic"}. Each run adds a new book folder. Shot 01 shows the empty book list, so delete
// the folders of earlier runs before a full run (keep only `.tei-editor.json`).

const [OWNER, REPO] = (process.env.WALK_REPO ?? 'nakamura196/tei-iiif-editor-walkthrough').split('/')
const MANIFEST = process.env.WALK_MANIFEST ?? 'https://archives.bge-geneve.ch/ark:/17786/vtae4a028015a740003/manifest'
const OUT = process.env.WALK_OUT ?? '../../docs/walkthrough/genetic/img'
const PHASE = process.env.WALK_PHASE ?? 'all'
const { SESSION_KEY, GH_TOKEN, GH_LOGIN } = process.env

test.skip(!SESSION_KEY || !GH_TOKEN, 'needs SESSION_KEY and GH_TOKEN')
test.setTimeout(300_000)
test.use({ video: 'off', viewport: { width: 1440, height: 900 } })

mkdirSync(OUT, { recursive: true })
const shot = (page: Page, name: string) => page.screenshot({ path: `${OUT}/${name}.png` })
// Wait until every image inside `scope` has loaded (or failed), instead of a fixed pause.
const imagesSettled = (page: Page, scope = 'body') =>
  page.waitForFunction(
    // Only images on screen (lazy images further down never start loading). The box around
    // the image is measured, because an image that has not loaded yet can be 0 px wide.
    (sel) =>
      [...document.querySelectorAll<HTMLImageElement>(`${sel} img`)]
        .filter((i) => {
          const r = (i.parentElement ?? i).getBoundingClientRect()
          return r.bottom > 0 && r.top < innerHeight && r.width > 0
        })
        .every((i) => i.complete && i.naturalWidth > 0),
    scope,
    { timeout: 30_000 },
  )
const shotOf = (page: Page, sel: ReturnType<Page['locator']>, name: string) => sel.screenshot({ path: `${OUT}/${name}.png` })

test.beforeEach(async ({ context, baseURL }) => {
  const user = { login: GH_LOGIN ?? 'walk', name: null, email: null, image: null }
  const value = await seal(SESSION_KEY!, SESSION_COOKIE, { token: GH_TOKEN!, user }, 1800)
  await context.addCookies([
    { name: SESSION_COOKIE, value, url: new URL('/api', baseURL).href, httpOnly: true, secure: true, sameSite: 'Lax' },
  ])
})

test('walkthrough', async ({ page }) => {
  const folder = process.env.WALK_FOLDER ?? `ms-fr-225-${Date.now()}`
  const books = `/ja/books?owner=${OWNER}&repo=${REPO}`

  if (PHASE === 'all' || PHASE === 'book') {
    // 01: the empty book list
    await page.goto(books)
    await expect(page.getByRole('button', { name: '本を追加' })).toBeVisible({ timeout: 30_000 })
    await page.waitForTimeout(1500)
    await shot(page, '01-books-empty')

    // 02: add a book, title read from the manifest
    await page.getByRole('button', { name: '本を追加' }).click()
    await page.getByLabel('IIIF マニフェスト（任意）').fill(MANIFEST)
    await page.getByRole('button', { name: '書名を読み込む' }).click()
    // The title field only: the manifest field's label also contains "書名" (its button "書名を読み込む").
    await expect(page.getByRole('textbox', { name: /^書名/ })).not.toHaveValue('', { timeout: 30_000 })
    await expect(page.getByRole('button', { name: '書名を読み込む' })).toBeEnabled()
    await page.getByLabel('請求記号').fill('Ms. fr. 225')
    await page.getByLabel('フォルダ名').fill(folder)
    await shot(page, '02-add-book')
    await page.getByRole('button', { name: '本を作る' }).click()
    await expect(page).toHaveURL(new RegExp(`book=${folder}`))
    await page.waitForTimeout(1000)
    await shot(page, '03-book-no-pages')

    // 04: add pages from the manifest
    await page.getByRole('button', { name: 'ページを追加' }).click()
    const dialog = page.getByRole('dialog')
    await expect(dialog.getByRole('checkbox').first()).toBeVisible({ timeout: 30_000 })
    await imagesSettled(page, '[role=dialog]')
    await dialog.getByRole('checkbox').nth(11).check()
    await dialog.getByRole('checkbox').nth(12).check()
    await page.waitForTimeout(500)
    await shot(page, '04-add-pages-manifest')
    // 05: halves of a double page
    await dialog.getByLabel('使う範囲:').selectOption('both')
    await page.waitForTimeout(800)
    await shot(page, '05-add-pages-halves')
    await dialog.getByRole('button', { name: /ページを追加|件.*追加|追加/ }).last().click()
    await expect(dialog).toBeHidden({ timeout: 90_000 })
    await expect(page.locator('ol img')).toHaveCount(4, { timeout: 30_000 })
    await imagesSettled(page, 'ol')
    await shot(page, '06-book-pages')
  }

  // 07: open the first page in the genetic editor
  await page.goto(`${books}&book=${folder}`)
  const rows = page.locator('ol > li')
  await expect(rows.first()).toBeVisible({ timeout: 30_000 })
  await rows.nth(1).getByRole('link').first().click()
  await expect(page.locator('[data-editor-mode="genetic"]')).toBeVisible({ timeout: 30_000 })
  await page.waitForTimeout(4000) // image tiles
  await shot(page, '07-editor-empty')

  // 08: add a layer and name it
  await page.getByTestId('ge-layer-add').click()
  await expect(page.getByTestId('ge-layer')).toHaveCount(1)
  await page.getByTestId('ge-layer-name').fill('最初の筆')
  await page.waitForTimeout(500)
  await shot(page, '08-layer-added')

  // 09: draw a rectangle around the chapter heading ("Chapitre II.")
  await page.getByTestId('ge-tool-rect').click()
  const overlay = page.getByTestId('ge-overlay')
  let box = await overlay.boundingBox()
  // Wait until the image stands still, then measure.
  await expect
    .poll(async () => {
      const prev = box
      box = await overlay.boundingBox()
      return Boolean(prev && box && Math.abs(prev.x - box.x) + Math.abs(prev.width - box.width) < 0.5)
    })
    .toBe(true)
  // Both coordinates as fractions of the image's width (its height may run below the screen).
  const at = (fx: number, fy: number) => [box!.x + fx * box!.width, box!.y + fy * box!.width] as const
  await page.mouse.move(...at(0.33, 0.227))
  await page.mouse.down()
  await page.mouse.move(...at(0.56, 0.278), { steps: 8 })
  await page.mouse.up()
  await expect(page.getByTestId('ge-sign-editor')).toBeVisible()
  await page.waitForTimeout(800) // the view zooms to the new sign
  await shot(page, '09-sign-drawn')

  // 10: type what is written there
  await page.getByTestId('ge-sign-text').fill('Chapitre II.')
  await page.waitForTimeout(300)
  await shot(page, '10-sign-text')

  // 11: save
  await page.getByRole('button', { name: '保存', exact: true }).click()
  await expect(page.getByTestId('ge-save-status')).toHaveText('保存しました', { timeout: 30_000 })
  await shot(page, '11-saved')
  console.log('FOLDER', folder)
})
