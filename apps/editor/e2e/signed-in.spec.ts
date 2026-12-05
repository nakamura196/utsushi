import { test, expect, type Request } from '@playwright/test'
import { seal } from '../worker/src/seal'
import { SESSION_COOKIE } from '../worker/src/app'

// Signed-in flows in a real browser against `vite dev` + `wrangler dev`:
// repository list, folder listing, opening a file, save and squash-save.
// Not part of `pnpm e2e`. Run with `pnpm smoke:browser`
// (worker/scripts/browser-smoke.zsh), which starts the API Worker with a
// throwaway SESSION_KEY and passes the `gh auth token`.
//
// The session cookie is sealed the way the OAuth callback seals it and put into
// the browser, so the browser itself sends the cookie and Origin (the parts the
// Vitest smoke test fakes). Writes to SMOKE_REPO, a throwaway test repository.

const [OWNER, REPO] = (process.env.SMOKE_REPO ?? 'nakamura196/tei-iiif-editor-squash-test').split('/')
const PATH = process.env.SMOKE_PATH ?? 'docs/test.xml'
const { SESSION_KEY, GH_TOKEN, GH_LOGIN } = process.env

test.skip(!SESSION_KEY || !GH_TOKEN, 'needs SESSION_KEY and GH_TOKEN (pnpm smoke:browser)')

async function gh<T>(path: string): Promise<T> {
  const res = await fetch(`https://api.github.com${path}`, {
    headers: { authorization: `Bearer ${GH_TOKEN}`, accept: 'application/vnd.github+json' },
  })
  if (!res.ok) throw new Error(`${path}: ${res.status}`)
  return res.json() as Promise<T>
}
type Commit = { sha: string; parents: { sha: string }[]; commit: { message: string } }
// Expected 404: the repository has no .tei-editor.json, which means the OCR editor (lib/editor-mode.ts).
// The editor looks for .tei-editor.json in the file's folder and each folder above it; a missing one is a 404.
const expected404 = (r: { status(): number; url(): string }) =>
  r.status() === 404 && decodeURIComponent(new URL(r.url()).pathname).endsWith('/.tei-editor.json')
const head = async () => (await gh<Commit[]>(`/repos/${OWNER}/${REPO}/commits?per_page=1`))[0]

test.beforeEach(async ({ context, baseURL }) => {
  const user = { login: GH_LOGIN ?? 'smoke', name: null, email: null, image: null }
  const value = await seal(SESSION_KEY!, SESSION_COOKIE, { token: GH_TOKEN!, user }, 600)
  await context.addCookies([
    { name: SESSION_COOKIE, value, url: new URL('/api', baseURL).href, httpOnly: true, secure: true, sameSite: 'Lax' },
  ])
  await context.addInitScript(() => {
    try {
      window.localStorage.setItem('tei-editor-intro-dismissed', '1')
    } catch {
      /* ignore */
    }
  })
})

test('repository list and folder listing', async ({ page }) => {
  const failed: string[] = []
  page.on('response', async (r) => {
    if (r.url().includes('/api/gh/') && r.status() >= 400 && !expected404(r)) failed.push(`${r.status()} ${r.url()} ${await r.text()}`)
  })
  await page.goto('/ja/github')
  // The list is loaded page by page from /api/gh/user/repos; the test repo must be in it.
  await expect(page.getByText(REPO, { exact: true }).first()).toBeVisible()
  // Pages 2.. load in parallel; a full navigation now would abort them (Octokit reports that as 500).
  await page.waitForLoadState('networkidle')

  await page.goto(`/ja/github?owner=${OWNER}&repo=${REPO}`)
  await expect(page.getByText(PATH.split('/')[0], { exact: true }).first()).toBeVisible()
  expect(failed).toEqual([])
})

test('save, then squash-save the next edit', async ({ page }) => {
  const ghCalls: string[] = []
  page.on('request', (r: Request) => {
    const u = new URL(r.url())
    if (u.pathname.startsWith('/api/gh/')) ghCalls.push(`${r.method()} ${u.pathname.slice('/api/gh/'.length)}`)
  })
  const failed: string[] = []
  page.on('response', (r) => {
    if (r.url().includes('/api/gh/') && r.status() >= 400 && !expected404(r)) failed.push(`${r.status()} ${r.url()}`)
  })

  const before = await head()
  await page.goto(`/ja/editor?gh_owner=${OWNER}&gh_repo=${REPO}&gh_path=${encodeURIComponent(PATH)}`)
  const line = page.locator('[data-line-key]').first()
  await expect(line).toBeVisible()

  async function editAndSave(marker: string, prevHead: string) {
    await line.locator('p').dblclick()
    const box = line.locator('textarea')
    await box.fill(`browser smoke ${marker}`)
    await box.press('Enter')
    await page.getByRole('button', { name: '上書き保存' }).click()
    await expect(page.getByText('GitHubに正常に保存されました！').first()).toBeVisible()
    await expect.poll(async () => (await head()).sha, { timeout: 30_000 }).not.toBe(prevHead)
    return head()
  }

  // 1st save: a new commit on the old head, or (if the old head is a save from
  // a few minutes ago with the same message) folded into it.
  const first = await editAndSave(new Date().toISOString(), before.sha)
  expect([before.sha, before.parents[0]?.sha]).toContain(first.parents[0].sha)

  // 2nd save right after: always folded into the 1st (same parent).
  ghCalls.length = 0
  const second = await editAndSave(`${new Date().toISOString()} (2)`, first.sha)
  expect(second.parents[0].sha).toBe(first.parents[0].sha)

  console.log(`commits: ${before.sha.slice(0, 7)} → ${first.sha.slice(0, 7)} → (squashed) ${second.sha.slice(0, 7)}`)
  console.log(`2nd save calls:\n  ${ghCalls.join('\n  ')}`)
  expect(failed).toEqual([])
})
