import { test, expect } from '@playwright/test'
import { seal } from '../worker/src/seal'
import { SESSION_COOKIE } from '../worker/src/app'

// "Last commit" column of the book lists against real GitHub. Read only: nothing is written.
// Run with `SMOKE_SPEC=e2e/last-commit.signed-in.spec.ts zsh worker/scripts/browser-smoke.zsh`.
// LAST_COMMIT_REPOS: space-separated `owner/repo[@branch]`, a genetic and an OCR repository by default.

const REPOS = (process.env.LAST_COMMIT_REPOS ?? 'nakamura196/rousseau-ge-data toyo-bunko/toyo_urenja_tei@books-list').split(/\s+/).filter(Boolean)
const SHOTS = process.env.LAST_COMMIT_SHOTS
const { SESSION_KEY, GH_TOKEN, GH_LOGIN } = process.env

test.skip(!SESSION_KEY || !GH_TOKEN, 'needs SESSION_KEY and GH_TOKEN (worker/scripts/browser-smoke.zsh)')
test.setTimeout(120_000)

test.beforeEach(async ({ context, baseURL }) => {
  const user = { login: GH_LOGIN ?? 'smoke', name: null, email: null, image: null }
  const value = await seal(SESSION_KEY!, SESSION_COOKIE, { token: GH_TOKEN!, user }, 600)
  await context.addCookies([{ name: SESSION_COOKIE, value, url: new URL('/api', baseURL).href, httpOnly: true, secure: true, sameSite: 'Lax' }])
})

async function lastCommitSha(owner: string, repo: string, path: string, branch?: string): Promise<string | undefined> {
  const q = new URLSearchParams({ path, per_page: '1', ...(branch ? { sha: branch } : {}) })
  const res = await fetch(`https://api.github.com/repos/${owner}/${repo}/commits?${q}`, { headers: { authorization: `Bearer ${GH_TOKEN}` } })
  const [c] = (await res.json()) as { sha: string }[]
  return c?.sha
}

for (const spec of REPOS) {
  const [full, branch] = spec.split('@')
  const [owner, repo] = full.split('/')
  test(`last commit column: ${spec}`, async ({ page }) => {
    const asked: string[] = []
    page.on('request', (r) => {
      if (/\/repos\/[^/]+\/[^/]+\/commits\?/.test(r.url())) asked.push(r.url())
    })
    await page.setViewportSize({ width: 1440, height: 900 })
    const q = new URLSearchParams({ owner, repo, ...(branch ? { branch } : {}) })
    await page.goto(`/ja/books?${q}`)
    await expect(page.getByTestId('file-books-last-commit-head')).toBeVisible({ timeout: 60_000 })
    const rows = page.locator('tr[data-commit-path]')
    const total = await rows.count()
    // The first row on screen gets a linked commit.
    const first = rows.first()
    const link = first.getByTestId('last-commit')
    await expect(link).toBeVisible({ timeout: 30_000 })
    const path = (await first.getAttribute('data-commit-path'))!
    const href = (await link.getAttribute('href'))!
    expect(href).toBe(`https://github.com/${owner}/${repo}/commit/${await lastCommitSha(owner, repo, path, branch)}`)
    await page.waitForTimeout(2_000)
    const shown = await page.getByTestId('last-commit').count()
    console.log(`${spec}: ${total} books, ${asked.length} commit lookups, ${shown} shown; first ${path} -> ${await link.innerText()}`)
    // Only the rows on screen (plus a margin) are asked, not the whole list.
    if (total > 60) expect(asked.length).toBeLessThan(total / 2)
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/last-commit-${repo}.png` })
  })
}
