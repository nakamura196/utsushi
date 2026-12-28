import { test, expect, type Page } from '@playwright/test'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { MockGitHub } from './support/mock-github'
import { GENETIC_REPO, OCR_REPO, geneticRepoFiles, ocrRepoFiles } from './support/stage5-fixtures'

// Demo video (Japanese captions and narration) of the Stage 5 workflow, for review by the project owner.
// Same in-memory GitHub as e2e/stage5-tour.spec.ts; the tour asserts, this one only shows, slowly.
// Captions come from DEMO_SCRIPT_DIR/script.json and stay up for the clip length in durations.json;
// the time of each caption is written to DEMO_SCRIPT_DIR/timeline-<name>.json so the clips can be muxed later.
// Run: DEMO_SCRIPT_DIR=<dir> pnpm exec playwright test e2e/stage5-demo-ja.spec.ts  (video under e2e/.artifacts)

const DIR = process.env.DEMO_SCRIPT_DIR
test.skip(!DIR, 'DEMO_SCRIPT_DIR is not set')
const script: Record<string, string> = DIR
  ? Object.fromEntries(
      (JSON.parse(readFileSync(join(DIR, 'script.json'), 'utf8')) as { id: string; caption: string }[]).map((e) => [e.id, e.caption]),
    )
  : {}
const durations: Record<string, number> = DIR ? JSON.parse(readFileSync(join(DIR, 'durations.json'), 'utf8')) : {}

test.use({
  locale: 'ja-JP',
  // 4K: 1920x1080 at scale 2. Headless recording ignores deviceScaleFactor (it records CSS pixels into the
  // top-left corner), so the browser itself is started at scale 2 (same as ~/git/blog common/kakeai/recorder.mjs).
  viewport: { width: 1920, height: 1080 },
  deviceScaleFactor: 2,
  launchOptions: { args: ['--force-device-scale-factor=2'] },
  video: { mode: 'on', size: { width: 3840, height: 2160 } },
})
test.setTimeout(300_000)

let t0 = 0
let timeline: { id: string; ms: number }[] = []
test.beforeEach(() => {
  t0 = Date.now()
  timeline = []
})

async function caption(page: Page, id: string) {
  const text = script[id]
  if (text === undefined) throw new Error(`no caption ${id}`)
  await page.evaluate((t) => {
    let el = document.getElementById('__demo_caption')
    if (!el) {
      el = document.createElement('div')
      el.id = '__demo_caption'
      el.style.cssText =
        'position:fixed;left:50%;bottom:28px;transform:translateX(-50%);z-index:2147483647;max-width:1400px;' +
        'background:rgba(17,24,39,.88);color:#fff;font:600 30px/1.5 "Hiragino Sans","Noto Sans JP",sans-serif;' +
        'padding:14px 30px;border-radius:12px;text-align:center;pointer-events:none;white-space:pre-line'
      document.body.appendChild(el)
    }
    el.textContent = t
  }, text)
  timeline.push({ id, ms: Date.now() - t0 })
  await page.waitForTimeout(Math.round((durations[id] ?? 3) * 1000) + 700)
}

function saveTimeline(name: string) {
  mkdirSync(DIR!, { recursive: true })
  writeFileSync(join(DIR!, `timeline-${name}.json`), JSON.stringify(timeline, null, 1))
}

async function waitImage(page: Page) {
  await page.locator('.openseadragon-canvas canvas').first().waitFor({ timeout: 30_000 })
  await page.waitForTimeout(1500)
}

async function toBookView(page: Page, repo: string) {
  await page.goto('/ja')
  await page.waitForLoadState('networkidle')
  await caption(page, 'top')
  await page.getByRole('link', { name: /GitHubファイルを閲覧/ }).first().click()
  await expect(page).toHaveURL(/\/ja\/github/)
  await caption(page, 'gh')
  await page.getByText(repo, { exact: true }).first().click()
  await page.getByRole('link', { name: '本の一覧を開く' }).waitFor()
  await caption(page, 'bookview')
  await page.getByRole('link', { name: '本の一覧を開く' }).click()
  await expect(page).toHaveURL(/\/ja\/books/)
}

test('OCR（1 冊 = 1 ファイル）', async ({ page }) => {
  const github = new MockGitHub([{ ...OCR_REPO, files: ocrRepoFiles() }])
  await github.install(page)
  await page.goto('/ja')
  await caption(page, 'o0')
  await toBookView(page, OCR_REPO.repo)

  const table = page.getByTestId('file-books-table')
  await table.waitFor()
  const row = (shelf: string) => table.getByRole('row').filter({ hasText: shelf })
  await caption(page, 'o1')
  await row('001-01').scrollIntoViewIfNeeded()
  await caption(page, 'o2')
  await caption(page, 'o3')

  await row('001-01').getByTestId('file-books-open').click()
  const canvases = page.getByTestId('canvas-table')
  await canvases.waitFor()
  await caption(page, 'o4')
  await caption(page, 'o5')
  await page.getByTestId('canvas-assignee-filter').selectOption('bob')
  await caption(page, 'o6')
  await page.getByTestId('canvas-assignee-filter').selectOption('')
  await caption(page, 'o7')

  const c = (n: number) => canvases.locator(`[data-canvas="c00101p${n}"]`)
  await c(4).getByTestId('canvas-select').click()
  await caption(page, 'o8')
  await c(6).getByTestId('canvas-select').click({ modifiers: ['Shift'] })
  await caption(page, 'o9')
  await page.getByTestId('assignee-select').selectOption('alice')
  await page.getByTestId('canvas-bulk-status').selectOption('done')
  await caption(page, 'o10')
  await page.getByTestId('assignee-apply').click()
  await page.getByTestId('canvas-note').waitFor()
  await caption(page, 'o11')
  await caption(page, 'o12')

  await c(3).getByRole('link').first().click()
  await expect(page).toHaveURL(/\/ja\/editor\?.*page=3/)
  await page.getByTestId('left-tab-status').click()
  await page.getByTestId('book-status').waitFor()
  await waitImage(page)
  await caption(page, 'o13')
  await caption(page, 'o14')
  await page.getByTestId('book-status').locator('select').selectOption('done')
  await expect(page.getByTestId('book-status').locator('select')).toHaveValue('done')
  await caption(page, 'o14b')
  await page.goBack()
  await canvases.waitFor()
  await caption(page, 'o15')
  await page.getByRole('navigation', { name: 'breadcrumb' }).getByRole('link', { name: '本の一覧', exact: true }).click()
  await table.waitFor()
  await caption(page, 'o16')
  saveTimeline('ocr')
})

test('生成過程（1 頁 = 1 ファイル）', async ({ page }) => {
  const github = new MockGitHub([{ ...GENETIC_REPO, files: geneticRepoFiles() }])
  await github.install(page)
  await page.goto('/ja')
  await caption(page, 'g0')
  await toBookView(page, GENETIC_REPO.repo)

  const card = page.getByTestId('file-books-open').filter({ hasText: 'ms225' })
  await card.waitFor()
  await caption(page, 'g1')
  await card.click()
  const canvases = page.getByTestId('canvas-table')
  await canvases.waitFor()
  await caption(page, 'g2')
  await page.getByTestId('view-thumbnails').click()
  await caption(page, 'g3')
  await page.getByTestId('view-table').click()
  await canvases.waitFor()

  await canvases.locator('[data-canvas="ms225/f002v.xml"]').getByTestId('canvas-select').click()
  await canvases.locator('[data-canvas="ms225/f003r.xml"]').getByTestId('canvas-select').click({ modifiers: ['Shift'] })
  await caption(page, 'g4')
  await page.getByTestId('assignee-select').selectOption('alice')
  await page.getByTestId('canvas-bulk-status').selectOption('done')
  await page.getByTestId('assignee-apply').click()
  await page.getByTestId('canvas-note').waitFor()
  await caption(page, 'g5')

  await canvases.locator('[data-canvas="ms225/f001r.xml"]').getByRole('link').first().click()
  await page.locator('[data-editor-mode="genetic"]').waitFor({ timeout: 30_000 })
  await waitImage(page)
  await caption(page, 'g6')
  await caption(page, 'g7')
  saveTimeline('genetic')
})
