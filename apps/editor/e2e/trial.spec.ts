import { test, expect, type Page } from '@playwright/test'

// Trial mode (docs/plans/public-trial.md, C): a signed-in user opens a repository they cannot push to.
// The editor shows the trial strip, keeps editing, and never commits.
// Runs against mocked /api/auth and /api/gh routes; no GitHub token is needed.

const OWNER = 'someone-else'
const REPO = 'sample'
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
  <text><body><pb n="1" facs="#page-0"/><p><lb corresp="#z1" n="1" type="line"/>一行目</p></body></text>
</TEI>
`

async function mockGitHub(page: Page, push: boolean, writes: string[]) {
  await page.route('**/api/auth/session', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ user: { login: 'tester', name: 'Tester', email: null, image: null } }),
    }),
  )
  await page.route(`**/api/gh/repos/${OWNER}/${REPO}**`, (route) => {
    const req = route.request()
    const rel = decodeURIComponent(new URL(req.url()).pathname).slice(`/api/gh/repos/${OWNER}/${REPO}`.length)
    if (req.method() !== 'GET') {
      writes.push(`${req.method()} ${rel}`)
      return route.fulfill({ status: 403, contentType: 'application/json', body: '{"message":"denied"}' })
    }
    if (rel === '' || rel === '/') {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ default_branch: 'main', is_template: true, permissions: { admin: false, push, pull: true } }),
      })
    }
    if (rel === `/contents/${FILE}`) {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          type: 'file',
          name: FILE,
          path: FILE,
          encoding: 'base64',
          sha: 'sha-1',
          content: Buffer.from(TEI, 'utf8').toString('base64'),
        }),
      })
    }
    // No .tei-editor.json: the OCR editor.
    return route.fulfill({ status: 404, contentType: 'application/json', body: '{"message":"Not Found"}' })
  })
}

const editorUrl = (locale: string) =>
  `/${locale}/editor?${new URLSearchParams({ gh_owner: OWNER, gh_repo: REPO, gh_path: FILE })}`

test('a repository without push access opens in trial mode', async ({ page }) => {
  const writes: string[] = []
  await mockGitHub(page, false, writes)
  await page.goto(editorUrl('en'))

  const banner = page.getByTestId('trial-banner')
  await expect(banner).toBeVisible()
  await expect(banner).toContainText('Trial')
  await expect(banner.getByRole('link', { name: /template/i })).toHaveAttribute(
    'href',
    `https://github.com/${OWNER}/${REPO}/generate`,
  )
  // The save button stays enabled; pressing it explains instead of committing.
  const save = page.getByRole('button', { name: 'Save', exact: true })
  await expect(save).toBeEnabled()
  await expect(save).toHaveAttribute('title', /cannot write/i)
  await save.click()
  const dialog = page.getByTestId('trial-save-dialog')
  await expect(dialog.getByRole('heading', { name: 'You cannot save to this repository' })).toBeVisible()
  await expect(dialog.getByRole('button', { name: 'Sign in and save' })).toHaveCount(0)
  await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeVisible()
  await expect(dialog.getByRole('link', { name: /template/i })).toHaveAttribute('href', `https://github.com/${OWNER}/${REPO}/generate`)
  const download = page.waitForEvent('download')
  await dialog.getByRole('button', { name: 'Download XML' }).click()
  expect((await download).suggestedFilename()).toMatch(/^page-001_\d{8}_\d{6}\.xml$/)
  await expect(dialog).toHaveCount(0)
  expect(writes).toEqual([])
})

test('a repository with push access shows no trial strip', async ({ page }) => {
  const writes: string[] = []
  await mockGitHub(page, true, writes)
  await page.goto(editorUrl('en'))
  await expect(page.getByRole('button', { name: 'Save', exact: true })).toBeEnabled()
  await expect(page.getByTestId('trial-banner')).toHaveCount(0)
})

const draftKey = `utsushi:draft:${JSON.stringify([OWNER, REPO, '', FILE])}`
const EDITED = TEI.replace('一行目', '編集済みの一行目')

async function seedDraft(page: Page, baseSha: string) {
  const draft = { xml: EDITED, baseSha, baseHash: 'unused', savedAt: Date.now(), editor: 'ocr' }
  await page.addInitScript(
    ([key, value]) => {
      // Only once: a reload must not bring the draft back.
      if (!sessionStorage.getItem('seeded')) {
        sessionStorage.setItem(key, value)
        sessionStorage.setItem('seeded', '1')
      }
    },
    [draftKey, JSON.stringify(draft)],
  )
}

test('edits kept across sign-in come back when the file is unchanged', async ({ page }) => {
  const writes: string[] = []
  await mockGitHub(page, true, writes)
  await page.route('https://images.example.org/**', (route) =>
    route.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100"/>' }),
  )
  await seedDraft(page, 'sha-1')
  await page.goto(editorUrl('en'))

  await expect(page.getByText('Your unsaved changes were restored. Press Save to commit them.')).toBeVisible()
  await expect(page.getByText('編集済みの一行目').first()).toBeVisible()
  expect(await page.evaluate((k) => sessionStorage.getItem(k), draftKey)).toBeNull()
  // Nothing is committed until the user presses Save.
  expect(writes).toEqual([])
})

test('edits kept across sign-in are not restored over a changed file; they can be downloaded', async ({ page }) => {
  const writes: string[] = []
  await mockGitHub(page, true, writes)
  await seedDraft(page, 'sha-old')
  await page.goto(editorUrl('en'))

  const notice = page.getByTestId('draft-stale-notice')
  await expect(notice).toBeVisible()
  await expect(page.getByText('編集済みの一行目')).toHaveCount(0)
  const download = page.waitForEvent('download')
  await notice.getByRole('button', { name: 'Download your changes' }).click()
  await download
  await notice.getByRole('button', { name: 'Dismiss' }).click()
  await expect(notice).toHaveCount(0)
  expect(await page.evaluate((k) => sessionStorage.getItem(k), draftKey)).toBeNull()
  expect(writes).toEqual([])
})
