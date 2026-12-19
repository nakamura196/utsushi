import { test, expect, type Page } from '@playwright/test'

// Reading a public repository without signing in (docs/plans/public-trial.md, B).
// The browser talks to api.github.com and raw.githubusercontent.com directly; both are mocked here.
// Nothing may go to our Worker's /api/gh, and nothing may be written.

const OWNER = 'someone'
const REPO = 'public-tei'
const FILE = 'page-001.xml'

const TEI = `<?xml version="1.0" encoding="UTF-8"?>
<TEI xmlns="http://www.tei-c.org/ns/1.0">
  <teiHeader><fileDesc><titleStmt><title>Sample</title></titleStmt>
    <publicationStmt><p/></publicationStmt><sourceDesc><p/></sourceDesc></fileDesc></teiHeader>
  <facsimile>
    <surface xml:id="page-0" n="1" ulx="0" uly="0" lrx="100" lry="100">
      <graphic url="https://images.example.org/p1.png"/>
      <zone xml:id="z1" ulx="10" uly="10" lrx="50" lry="90"/>
    </surface>
  </facsimile>
  <text><body><pb facs="#page-0"/><p><lb facs="#z1"/>一行目の本文</p></body></text>
</TEI>
`

interface Traffic {
  api: string[]
  raw: string[]
  worker: string[]
  writes: string[]
}

async function mockSignedOutGitHub(page: Page, opts: { rateLimited?: boolean } = {}): Promise<Traffic> {
  const traffic: Traffic = { api: [], raw: [], worker: [], writes: [] }
  await page.route('**/api/auth/session', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: '{}' }),
  )
  await page.route('**/api/gh/**', (route) => {
    traffic.worker.push(route.request().url())
    return route.fulfill({ status: 401, contentType: 'application/json', body: '{"code":"NO_SESSION"}' })
  })
  const cors = { 'access-control-allow-origin': '*', 'access-control-expose-headers': 'x-ratelimit-remaining, x-ratelimit-reset' }
  await page.route('https://api.github.com/**', (route) => {
    const req = route.request()
    const path = decodeURIComponent(new URL(req.url()).pathname)
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { ...cors, 'access-control-allow-headers': '*' } })
    traffic.api.push(`${req.method()} ${path}`)
    if (req.method() !== 'GET') {
      traffic.writes.push(path)
      return route.fulfill({ status: 401, headers: cors, body: '{}' })
    }
    if (opts.rateLimited) {
      return route.fulfill({
        status: 403,
        headers: { ...cors, 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': String(Math.floor(Date.now() / 1000) + 1800) },
        contentType: 'application/json',
        body: '{"message":"API rate limit exceeded"}',
      })
    }
    const base = `/repos/${OWNER}/${REPO}`
    if (path === base) {
      return route.fulfill({
        headers: cors,
        contentType: 'application/json',
        body: JSON.stringify({ default_branch: 'main', is_template: true, private: false }),
      })
    }
    if (path === `${base}/branches`) {
      return route.fulfill({ headers: cors, contentType: 'application/json', body: JSON.stringify([{ name: 'main', protected: false }]) })
    }
    if (path === `${base}/contents/` || path === `${base}/contents`) {
      return route.fulfill({
        headers: cors,
        contentType: 'application/json',
        body: JSON.stringify([{ name: FILE, path: FILE, type: 'file', size: TEI.length, sha: 'x' }]),
      })
    }
    return route.fulfill({ status: 404, headers: cors, contentType: 'application/json', body: '{"message":"Not Found"}' })
  })
  await page.route('https://raw.githubusercontent.com/**', (route) => {
    const path = decodeURIComponent(new URL(route.request().url()).pathname)
    traffic.raw.push(path)
    if (path === `/${OWNER}/${REPO}/HEAD/${FILE}` || path === `/${OWNER}/${REPO}/HEAD/sub/${FILE}`) {
      return route.fulfill({ headers: cors, contentType: 'text/plain; charset=utf-8', body: TEI })
    }
    return route.fulfill({ status: 404, headers: cors, body: '404: Not Found' })
  })
  await page.route('https://images.example.org/**', (route) =>
    route.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100"/>' }),
  )
  return traffic
}

test('signed out: open a public repository by name, open a file, try it, save nothing', async ({ page }) => {
  const traffic = await mockSignedOutGitHub(page)
  await page.goto('/en/github')

  const picker = page.getByTestId('public-repo-picker')
  await expect(picker).toBeVisible()
  await picker.getByLabel(/Repository/).fill(`https://github.com/${OWNER}/${REPO}`)
  await picker.getByRole('button', { name: 'Open' }).click()

  await expect(page.getByText(FILE)).toBeVisible()
  await page.getByText(FILE).click()

  // The document came in: its one page and its region are on screen.
  await expect(page.getByText('Page 1 of 1')).toBeVisible()
  await expect(page.locator('[data-line-key]')).toHaveCount(1)
  const banner = page.getByTestId('trial-banner')
  await expect(banner).toContainText('Sign in to save')
  const save = page.getByRole('button', { name: 'Save', exact: true })
  await expect(save).toBeEnabled()

  // Save explains instead of committing; the XML can be downloaded from the dialog.
  await save.click()
  const dialog = page.getByTestId('trial-save-dialog')
  await expect(dialog.getByRole('heading', { name: 'Sign in to save' })).toBeVisible()
  await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeVisible()
  const download = page.waitForEvent('download')
  await dialog.getByRole('button', { name: 'Download XML' }).click()
  expect((await download).suggestedFilename()).toMatch(/^page-001_.*\.xml$/)

  // "Sign in and save" keeps the document in sessionStorage and goes to sign-in.
  await page.route('**/api/auth/signin**', (route) => route.fulfill({ contentType: 'text/html', body: '<html><body>sign-in</body></html>' }))
  await save.click()
  await dialog.getByRole('button', { name: 'Sign in and save' }).click()
  await page.waitForURL('**/api/auth/signin**')
  const drafts = await page.evaluate(() =>
    Object.keys(sessionStorage)
      .filter((k) => k.startsWith('utsushi:draft:'))
      .map((k) => ({ key: k, value: JSON.parse(sessionStorage.getItem(k) ?? '{}') })),
  )
  expect(drafts).toHaveLength(1)
  expect(drafts[0].key).toContain(`"${OWNER}","${REPO}"`)
  expect(drafts[0].key).toContain(FILE)
  expect(drafts[0].value.editor).toBe('ocr')
  expect(drafts[0].value.xml).toContain('corresp="#z1"')

  // The config file and the TEI came from raw; nothing went through our Worker; nothing was written.
  expect(traffic.raw).toContain(`/${OWNER}/${REPO}/HEAD/.tei-editor.json`)
  expect(traffic.raw).toContain(`/${OWNER}/${REPO}/HEAD/${FILE}`)
  expect(traffic.api.some((c) => c.includes('/contents/.tei-editor.json') || c.includes(`/contents/${FILE}`))).toBe(false)
  expect(traffic.worker).toEqual([])
  expect(traffic.writes).toEqual([])
  // A whole trial stays well inside GitHub's 60 calls per hour.
  expect(traffic.api.length).toBeLessThan(10)
})

test('signed out: a missing or private repository says so', async ({ page }) => {
  await mockSignedOutGitHub(page)
  await page.goto(`/en/editor?gh_owner=${OWNER}&gh_repo=private-one&gh_path=${FILE}`)
  await expect(page.getByText(/Repository .*private-one was not found/)).toBeVisible()
})

test('signed out: the hourly limit used up says when it comes back', async ({ page }) => {
  await mockSignedOutGitHub(page, { rateLimited: true })
  await page.goto(`/en/github?owner=${OWNER}&repo=${REPO}`)
  await expect(page.getByText(/limit .* is used up until/)).toBeVisible()
})

test('signed out: a file in a folder looks for that folder\'s .tei-editor.json first, then the root\'s', async ({ page }) => {
  // docs/plans/editor-modes.md, "Per-folder configuration": the nearest file wins; none at all = OCR.
  const traffic = await mockSignedOutGitHub(page)
  await page.goto(`/en/editor?gh_owner=${OWNER}&gh_repo=${REPO}&gh_path=sub/${FILE}`)
  await expect(page.getByText('Page 1 of 1')).toBeVisible()
  const configs = traffic.raw.filter((p) => p.endsWith('.tei-editor.json'))
  expect(configs).toEqual([`/${OWNER}/${REPO}/HEAD/sub/.tei-editor.json`, `/${OWNER}/${REPO}/HEAD/.tei-editor.json`])
  expect(traffic.worker).toEqual([])
})
