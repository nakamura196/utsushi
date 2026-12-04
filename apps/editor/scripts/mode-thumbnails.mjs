#!/usr/bin/env node
// Screenshots for the cards of the editing modes on the top page
// (lib/editor-modes-catalog.ts → public/modes/<id>.webp).
//
//   pnpm dev                                  # in another terminal (or any running dev server)
//   node scripts/mode-thumbnails.mjs [base] [id ...]
//
//   base  dev server origin (default http://localhost:3000, or $BASE_URL)
//   id    only these modes (default: all of them)
//
// The top page is public, so only public data may appear in these images. The
// script never signs in: for the modes that need a GitHub session it answers
// the session and the GitHub API (/api/gh/*) itself, from a made-up public
// demo repository ("demo-user/…") defined below. The page images are public
// domain (NDL Digital Collections, 曲亭馬琴手簡, info:ndljp/pid/2585164).
//
// Each screenshot is taken at 1440×900 and written as a 1200 px wide WebP. The
// WebP is encoded by the browser itself (canvas.toBlob), so no image library is needed.

import { chromium } from '@playwright/test'
import { writeFileSync, mkdirSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const editor = join(dirname(fileURLToPath(import.meta.url)), '..')
const outDir = join(editor, 'public', 'modes')
const args = process.argv.slice(2)
const base = (args.find((a) => /^https?:/.test(a)) ?? process.env.BASE_URL ?? 'http://localhost:3000').replace(/\/$/, '')
const only = args.filter((a) => !/^https?:/.test(a))
const LOCALE = 'ja'
const VIEWPORT = { width: 1440, height: 900 }
const OUT_WIDTH = 1200
const QUALITY = 0.8

// --- The made-up demo data -------------------------------------------------

const USER = { login: 'demo-user', name: 'Demo User', email: null, image: null }
// The written part of the letter (x 0–4800, y 600–3600 of the 8292×4794 original), at a third of its size.
const NDL_PAGE = 'https://dl.ndl.go.jp/api/iiif/2585164/R0000005/0,600,4800,3000/1600,/0/default.jpg' // 1600×1000

// One page of a letter in the genetic editor: two stages of writing, signs over the columns.
// Column boxes are those of the bundled sample (public/samples/sample-tei.xml, original pixels),
// moved into the pixels of NDL_PAGE.
const col = (id, ulx, uly, lrx, lry, text) => {
  const x = (v) => Math.round(v / 3)
  const y = (v) => Math.round((v - 600) / 3)
  return `        <zone type="sign" xml:id="${id}" ulx="${x(ulx)}" uly="${y(uly)}" lrx="${x(lrx)}" lry="${y(lry)}">\n          <seg>${text}</seg>\n        </zone>`
}
const GENETIC_PAGE = `<?xml version="1.0" encoding="UTF-8"?>
<TEI xmlns="http://www.tei-c.org/ns/1.0">
  <teiHeader>
    <fileDesc>
      <titleStmt>
        <title>Demo letter, page 1</title>
      </titleStmt>
      <publicationStmt>
        <authority>Demo</authority>
        <idno type="ge-editor">demo-letter/p1</idno>
      </publicationStmt>
      <sourceDesc>
        <p>Public domain image: NDL Digital Collections, info:ndljp/pid/2585164.</p>
      </sourceDesc>
    </fileDesc>
    <encodingDesc>
      <appInfo>
        <application ident="ge-editor-tei-profile" version="1">
          <label>GE Editor TEI profile</label>
        </application>
      </appInfo>
      <tagsDecl>
        <rendition xml:id="r_L_a" scheme="css">color: #d62728</rendition>
        <rendition xml:id="r_L_b" scheme="css">color: #1f77b4</rendition>
      </tagsDecl>
    </encodingDesc>
    <profileDesc>
      <creation>
        <listChange ordered="true">
          <change xml:id="ch_L_a" n="First draft"/>
          <change xml:id="ch_L_b" n="Revision"/>
        </listChange>
      </creation>
    </profileDesc>
  </teiHeader>
  <facsimile>
    <surface ulx="0" uly="0" lrx="1600" lry="1000">
      <graphic url="${NDL_PAGE}"/>
      <zone type="layer" xml:id="L_a" n="First draft" change="#ch_L_a" rendition="#r_L_a">
${col('z_1', 4351, 889, 4607, 3267, '一昼急極伺候今以気致気処へ')}
${col('z_2', 4148, 905, 4408, 3241, '御座候処貴地御揃奉仕請')}
${col('z_3', 3866, 914, 4145, 3242, '奉存候恐々一触共有之事')}
${col('z_4', 3619, 902, 3876, 3253, '御仕意被下候以下候貴意')}
${col('z_5', 3323, 894, 3608, 3271, '今度被遊候御呼悲被成')}
      </zone>
      <zone type="layer" xml:id="L_b" n="Revision" change="#ch_L_b" rendition="#r_L_b">
${col('z_6', 3011, 902, 3301, 3250, '尚又御用も専可申候')}
${col('z_7', 2711, 888, 2985, 3240, '追而可申上候')}
        <zone type="sign" subtype="polygon" xml:id="z_8">
          <path points="803,96 890,96 890,880 803,880"/>
          <seg>書入</seg>
        </zone>
      </zone>
    </surface>
  </facsimile>
</TEI>
`

// A list of books (one TEI file each) with their status and who changed it.
const BOOKS_INDEX = {
  version: 1,
  books: {
    '001': { file: 'docs/001.xml', title: '竹取物語', pages: 42, status: 'done', updated: '2026-11-20T08:12:00Z', statusBy: 'demo-user', statusAt: '2026-11-20T08:12:00Z' },
    '002': { file: 'docs/002.xml', title: '伊勢物語', pages: 66, status: 'done', updated: '2026-11-25T02:40:00Z', statusBy: 'demo-user', statusAt: '2026-11-25T02:40:00Z' },
    '003': { file: 'docs/003.xml', title: '土佐日記', pages: 31, status: 'in-progress', updated: '2026-12-01T05:03:00Z', statusBy: 'demo-user', statusAt: '2026-11-30T23:58:00Z' },
    '004': { file: 'docs/004.xml', title: '枕草子 上', pages: 118, status: 'in-progress', updated: '2026-12-02T06:21:00Z', statusBy: 'demo-user', statusAt: '2026-12-02T06:21:00Z' },
    '005': { file: 'docs/005.xml', title: '方丈記', pages: 24, status: 'todo', updated: '2026-12-03T01:10:00Z', statusBy: 'demo-user', statusAt: '2026-12-03T01:10:00Z' },
    '006': { file: 'docs/006.xml', title: '徒然草 上', pages: 87 },
    '007': { file: 'docs/007.xml', title: '徒然草 下', pages: 91 },
  },
}

const REPOS = {
  'demo-user/demo-letters': {
    '.tei-editor.json': JSON.stringify({ mode: 'genetic', profile: 'ge-v1' }),
    'demo-letter/p1.xml': GENETIC_PAGE,
  },
  'demo-user/demo-books': {
    '.tei-editor.json': JSON.stringify({ mode: 'ocr', books: { layout: 'file-per-book', dir: 'docs', index: 'books-index.json' } }),
    'books-index.json': JSON.stringify(BOOKS_INDEX, null, 2),
    ...Object.fromEntries(Object.values(BOOKS_INDEX.books).map((b) => [b.file, `<TEI xmlns="http://www.tei-c.org/ns/1.0"><teiHeader><fileDesc><titleStmt><title>${b.title}</title></titleStmt></fileDesc></teiHeader></TEI>`])),
  },
}

// --- A tiny fake of the GitHub REST API behind /api/gh ----------------------

const sha = (s) => {
  let h = 0
  for (const c of s) h = (h * 31 + c.codePointAt(0)) >>> 0
  return h.toString(16).padStart(8, '0').repeat(5)
}

function github(path, method, unknown) {
  const m = path.match(/^\/repos\/([^/]+)\/([^/]+)(\/.*)?$/)
  if (path === '/user') return { login: USER.login, name: USER.name, id: 1 }
  if (!m) return unknown()
  const full = `${m[1]}/${m[2]}`
  const files = REPOS[full]
  if (!files) return null
  const rest = m[3] ?? ''
  if (rest === '') {
    return { id: 1, name: m[2], full_name: full, private: false, default_branch: 'main', owner: { login: m[1] }, permissions: { admin: true, push: true, pull: true } }
  }
  const c = rest.match(/^\/contents\/?(.*)$/)
  if (c && method === 'GET') {
    const p = decodeURIComponent(c[1]).replace(/\/$/, '')
    if (p in files) {
      const text = files[p]
      return { type: 'file', encoding: 'base64', name: p.split('/').pop(), path: p, sha: sha(text), size: Buffer.byteLength(text), content: Buffer.from(text).toString('base64') }
    }
    const prefix = p ? `${p}/` : ''
    const children = new Map()
    for (const f of Object.keys(files)) {
      if (!f.startsWith(prefix)) continue
      const [name, ...more] = f.slice(prefix.length).split('/')
      children.set(name, more.length ? 'dir' : 'file')
    }
    if (!children.size) return null
    return [...children].map(([name, type]) => ({ type, name, path: prefix + name, sha: sha(prefix + name), size: type === 'file' ? Buffer.byteLength(files[prefix + name]) : 0 }))
  }
  if (rest.startsWith('/branches/')) return { name: 'main', commit: { sha: sha(full) } }
  if (rest.startsWith('/commits')) return []
  return unknown()
}

async function mockSignedIn(page) {
  await page.route('**/api/auth/session', (route) => route.fulfill({ json: { user: USER } }))
  await page.route('**/api/gh/**', (route) => {
    const url = new URL(route.request().url())
    const path = url.pathname.replace(/^\/api\/gh/, '')
    let missing = false
    const body = github(path, route.request().method(), () => {
      missing = true
      return null
    })
    if (missing) console.warn(`  (not faked) ${route.request().method()} ${path}${url.search}`)
    return body === null ? route.fulfill({ status: 404, json: { message: 'Not Found' } }) : route.fulfill({ json: body })
  })
}

// --- The shots ---------------------------------------------------------------

const SHOTS = {
  async ocr(page) {
    await page.goto(`${base}/${LOCALE}/editor?sample=japanese`)
    await page.locator('.openseadragon-canvas canvas').first().waitFor({ timeout: 60_000 })
  },
  async genetic(page) {
    await mockSignedIn(page)
    const q = new URLSearchParams({ gh_owner: 'demo-user', gh_repo: 'demo-letters', gh_path: 'demo-letter/p1.xml' })
    await page.goto(`${base}/${LOCALE}/editor?${q}`)
    await page.getByTestId('ge-overlay').locator('rect, polygon').first().waitFor({ timeout: 60_000 })
    // Pick the first column on the image (picking in the list would zoom out to show its surroundings).
    const overlay = page.getByTestId('ge-overlay')
    await page.waitForTimeout(2000) // let the image viewer finish its opening animation
    const box = await overlay.boundingBox()
    await page.mouse.click(box.x + (1493 / 1600) * box.width, box.y + (500 / 1000) * box.height)
    await page.getByTestId('ge-sign-editor').waitFor()
  },
  async books(page) {
    await mockSignedIn(page)
    const q = new URLSearchParams({ owner: 'demo-user', repo: 'demo-books' })
    await page.goto(`${base}/${LOCALE}/books?${q}`)
    await page.getByTestId('file-books-table').waitFor({ timeout: 60_000 })
  },
}

async function toWebp(page, png) {
  const dataUrl = await page.evaluate(
    async ({ src, width, quality }) => {
      const img = new Image()
      img.src = src
      await img.decode()
      const canvas = document.createElement('canvas')
      canvas.width = width
      canvas.height = Math.round((img.height * width) / img.width)
      const ctx = canvas.getContext('2d')
      ctx.imageSmoothingQuality = 'high'
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
      return canvas.toDataURL('image/webp', quality)
    },
    { src: `data:image/png;base64,${png.toString('base64')}`, width: OUT_WIDTH, quality: QUALITY },
  )
  if (!dataUrl.startsWith('data:image/webp')) throw new Error('this browser cannot encode WebP')
  return Buffer.from(dataUrl.split(',')[1], 'base64')
}

const browser = await chromium.launch()
mkdirSync(outDir, { recursive: true })
let failed = false
for (const [id, shoot] of Object.entries(SHOTS)) {
  if (only.length && !only.includes(id)) continue
  const context = await browser.newContext({ viewport: VIEWPORT, colorScheme: 'light', locale: LOCALE, timezoneId: 'Asia/Tokyo' })
  // Keep the first-visit intro and tours out of the picture.
  await context.addInitScript(() => {
    try {
      window.localStorage.setItem('tei-editor-intro-dismissed', '1')
    } catch {
      /* ignore */
    }
  })
  const page = await context.newPage()
  page.on('pageerror', (e) => console.warn(`  (page error) ${e.message}`))
  try {
    await shoot(page)
    await page.waitForLoadState('networkidle').catch(() => {})
    await page.waitForTimeout(1500) // let the image viewer finish its opening animation
    const png = await page.screenshot()
    const webp = await toWebp(page, png)
    const file = join(outDir, `${id}.webp`)
    writeFileSync(file, webp)
    console.log(`${id}: ${file} (${Math.round(webp.length / 1024)} KB)`)
  } catch (error) {
    failed = true
    await page.screenshot({ path: join(outDir, `${id}.failed.png`) }).catch(() => {})
    console.error(`${id}: ${error.message}`)
  }
  await context.close()
}
await browser.close()
process.exit(failed ? 1 : 0)
