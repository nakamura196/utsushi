import { test, expect } from '@playwright/test'
import { seal } from '../worker/src/seal'
import { SESSION_COOKIE } from '../worker/src/app'

// Book view against real GitHub (docs/plans/editor-modes.md, Stage 2):
// add a book, add pages from a IIIF manifest (whole and halves), by image
// address and by upload, and check what landed in the repository.
// Not part of `pnpm e2e`. Run with `pnpm smoke:books`, which starts the API
// Worker like `pnpm smoke:browser` does.
//
// Writes to BOOKS_REPO, a throwaway private repository whose
// `.tei-editor.json` says {"mode": "genetic"}. Each run adds a new book folder.

const [OWNER, REPO] = (process.env.BOOKS_REPO ?? 'nakamura196/tei-iiif-editor-books-test').split('/')
const MANIFEST = process.env.BOOKS_MANIFEST ?? 'https://archives.bge-geneve.ch/ark:/17786/vtae4a028015a740003/manifest'
const IMAGE_URL = process.env.BOOKS_IMAGE_URL ?? 'https://gallica.bnf.fr/iiif/ark:/12148/btv1b8447158w/f1/full/full/0/default.jpg'
const { SESSION_KEY, GH_TOKEN, GH_LOGIN } = process.env

test.skip(!SESSION_KEY || !GH_TOKEN, 'needs SESSION_KEY and GH_TOKEN (pnpm smoke:books)')
test.setTimeout(180_000)

async function gh<T>(path: string): Promise<T> {
  const res = await fetch(`https://api.github.com${path}`, {
    headers: { authorization: `Bearer ${GH_TOKEN}`, accept: 'application/vnd.github+json' },
  })
  if (!res.ok) throw new Error(`${path}: ${res.status}`)
  return res.json() as Promise<T>
}
const text = async (path: string, ref: string) => {
  const data = await gh<{ content: string }>(`/repos/${OWNER}/${REPO}/contents/${path}?ref=${ref}`)
  return Buffer.from(data.content, 'base64').toString('utf8')
}
type Commit = { sha: string; parents: { sha: string }[]; commit: { message: string }; files?: { filename: string }[] }
const headCommit = async () => {
  const [c] = await gh<Commit[]>(`/repos/${OWNER}/${REPO}/commits?per_page=1`)
  return gh<Commit>(`/repos/${OWNER}/${REPO}/commits/${c.sha}`)
}

// A 64×48 grey PNG (generated with zlib; no image library needed).
const TINY_PNG = 'iVBORw0KGgoAAAANSUhEUgAAAEAAAAAwCAAAAACEICPDAAAAJUlEQVR42u3MQREAAAwCIKMb3RD77SAA6VEEAoFAIBAIBALB12AwvgBbYhXmNQAAAABJRU5ErkJggg=='
const tinyPng = () => Buffer.from(TINY_PNG, 'base64')

test.beforeEach(async ({ context, baseURL }) => {
  const user = { login: GH_LOGIN ?? 'smoke', name: null, email: null, image: null }
  const value = await seal(SESSION_KEY!, SESSION_COOKIE, { token: GH_TOKEN!, user }, 600)
  await context.addCookies([
    { name: SESSION_COOKIE, value, url: new URL('/api', baseURL).href, httpOnly: true, secure: true, sameSite: 'Lax' },
  ])
})

test('add a book, then pages from the manifest, an image address and an upload', async ({ page }) => {
  const failed: string[] = []
  page.on('response', async (r) => {
    if (!r.url().includes('/api/gh/') || r.status() < 400) return
    // Expected: "is this name free?" lookups at the head commit (lib/github-commit.ts).
    if (r.status() === 404 && r.request().method() === 'GET' && /\/contents\/[^?]+\?ref=[0-9a-f]{40}$/.test(r.url())) return
    // Expected: listing books reads <folder>/book.json for every top-level folder; a folder without one
    // (such as those left by `pnpm smoke:genetic`) is not a book.
    if (r.status() === 404 && r.request().method() === 'GET' && /\/contents\/[^/?]+%2Fbook\.json$/.test(r.url())) return
    failed.push(`${r.status()} ${r.request().method()} ${r.url()}`)
  })
  const folder = `smoke-${Date.now()}`
  const books = `/en/books?owner=${OWNER}&repo=${REPO}`

  // --- add a book (title read from the manifest)
  await page.goto(books)
  await page.getByRole('button', { name: 'Add book' }).click()
  await page.getByLabel('IIIF manifest (optional)').fill(MANIFEST)
  await page.getByRole('button', { name: 'Read title' }).click()
  await expect(page.getByLabel('Title *')).not.toHaveValue('', { timeout: 30_000 })
  await page.getByLabel('Shelfmark').fill('Ms. fr. 225')
  await page.getByLabel('Folder name').fill(folder)
  await page.getByRole('button', { name: 'Create book' }).click()
  await expect(page).toHaveURL(new RegExp(`book=${folder}`))
  await expect(page.getByText('No pages yet')).toBeVisible()

  let c = await headCommit()
  expect(c.commit.message).toBe(`Add book ${folder}`)
  expect(c.files?.map((f) => f.filename)).toEqual([`${folder}/book.json`])

  // --- from the manifest: canvas 2 whole, canvas 3 as both halves
  await page.getByRole('button', { name: 'Add pages' }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByText('86 images')).toBeVisible({ timeout: 30_000 })
  await dialog.getByRole('checkbox').nth(1).check()
  await dialog.getByRole('button', { name: 'Add page' }).click()
  await expect(dialog).toBeHidden({ timeout: 60_000 })
  await page.getByRole('button', { name: 'Add pages' }).click()
  await dialog.getByLabel('Use:').selectOption('both')
  await dialog.getByRole('checkbox').nth(2).check()
  await expect(dialog.getByText(/Adds 2 pages:.*-l, .*-r/)).toBeVisible()
  // The canvas added a moment ago is marked.
  await expect(dialog.getByText('already added')).toHaveCount(1)
  await dialog.getByRole('button', { name: 'Add 2 pages' }).click()
  await expect(dialog).toBeHidden({ timeout: 60_000 })

  // --- by image address
  await page.getByRole('button', { name: 'Add pages' }).click()
  await dialog.getByRole('tab', { name: 'Image address' }).click()
  await dialog.getByLabel('Image address').fill(IMAGE_URL)
  await dialog.getByRole('button', { name: 'Check' }).click()
  await dialog.getByLabel('Page (as written in the book)').fill('plat supérieur')
  await expect(dialog.getByLabel('File name')).toHaveValue('plat-superieur')
  await dialog.getByRole('button', { name: 'Add page' }).click()
  await expect(dialog).toBeHidden({ timeout: 60_000 })

  // --- by upload
  await page.getByRole('button', { name: 'Add pages' }).click()
  await dialog.getByRole('tab', { name: 'Upload a photo' }).click()
  await dialog.getByLabel('Photo').setInputFiles({ name: 'MsCH_96r.png', mimeType: 'image/png', buffer: tinyPng() })
  await expect(dialog.getByText('64 × 48 px')).toBeVisible()
  await expect(dialog.getByLabel('File name')).toHaveValue('msch_96r')
  await dialog.getByRole('button', { name: 'Add page' }).click()
  await expect(dialog).toBeHidden({ timeout: 60_000 })

  // --- what the page shows
  const rows = page.locator('ol > li')
  await expect(rows).toHaveCount(5)
  await expect(page.getByText('IIIF', { exact: true })).toHaveCount(3)
  // The uploaded image is read from the private repository and shown.
  const uploadedThumb = rows.nth(4).locator('img')
  await expect(uploadedThumb).toHaveAttribute('src', /^blob:/)
  await expect.poll(() => uploadedThumb.evaluate((i: HTMLImageElement) => i.naturalWidth)).toBe(64)

  // --- what is in the repository
  c = await headCommit()
  expect(c.commit.message).toBe(`Add page msch_96r to ${folder}`)
  expect(c.files?.map((f) => f.filename).sort()).toEqual(
    [`${folder}/book.json`, `${folder}/images/msch_96r.jpg`, `${folder}/msch_96r.xml`].sort(),
  )
  const book = JSON.parse(await text(`${folder}/book.json`, c.sha))
  expect(book.manifest).toBe(MANIFEST)
  expect(book.pages).toHaveLength(5)
  expect(book.pages[1]).toMatch(/-l$/)
  expect(book.pages[2]).toMatch(/-r$/)
  expect(book.pages.slice(3)).toEqual(['plat-superieur', 'msch_96r'])

  const left = await text(`${folder}/${book.pages[1]}.xml`, c.sha)
  expect(left).toMatch(/<graphic url="[^"]+\/0,0,\d+,\d+\/full\/0\/default\.jpg"\/>/)
  expect(left).toMatch(/<surface [^>]*sameAs="https:\/\/archives\.bge-geneve\.ch\//)
  const uploaded = await text(`${folder}/msch_96r.xml`, c.sha)
  expect(uploaded).toContain('<graphic url="images/msch_96r.jpg"/>')
  expect(uploaded).toContain('lrx="64" lry="48"')

  // --- opening a page goes to the genetic editor and back
  await rows.nth(0).getByRole('link').click()
  await expect(page.locator('[data-editor-mode="genetic"]')).toBeVisible()
  await page.getByRole('link', { name: 'Back to the book' }).click()
  await expect(page).toHaveURL(new RegExp(`book=${folder}`))

  expect(failed).toEqual([])
})
