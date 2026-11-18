// An account with ~800 repositories waited 12 s on "loading" while the server
// followed GitHub's 100-per-page list one page after another. The browser now
// shows page 1 at once and fetches the rest in parallel, capped at 10 pages.

import type { MockedFunction } from 'vitest'
import { loadAllRepos, MAX_REPO_PAGES } from '@/lib/github-repos'
import { fetchGitHubAPI } from '@/lib/github-fetch'

vi.mock('@/lib/github-fetch', () => ({ fetchGitHubAPI: vi.fn() }))

const mockFetch = fetchGitHubAPI as MockedFunction<typeof fetchGitHubAPI>

/** A server holding `total` repos, 100 per page. */
function serve(total: number, status = 200) {
  const lastPage = Math.max(1, Math.ceil(total / 100))
  mockFetch.mockImplementation(async (input) => {
    const page = Number(new URL(String(input), 'http://x').searchParams.get('page'))
    const repos = Array.from(
      { length: Math.max(0, Math.min(100, total - (page - 1) * 100)) },
      (_, i) => ({ id: (page - 1) * 100 + i }),
    )
    const body = { repos, page, lastPage }
    return { status, ok: status < 300, json: async () => body } as Response
  })
}

beforeEach(() => mockFetch.mockReset())

it('loads every page, in page order', async () => {
  serve(812)
  const result = await loadAllRepos<{ id: number }>()
  expect(result.repos).toHaveLength(812)
  expect(result.repos.map(r => r.id)).toEqual(Array.from({ length: 812 }, (_, i) => i))
  expect(result.truncated).toBe(false)
  expect(mockFetch).toHaveBeenCalledTimes(9)
})

it('reports page 1 before the rest arrive', async () => {
  serve(812)
  const progress: [number, number][] = []
  await loadAllRepos<{ id: number }>((repos, expected) => progress.push([repos.length, expected]))
  expect(progress[0]).toEqual([100, 900])
  expect(progress[progress.length - 1][0]).toBe(812)
})

it('stops at the page cap and says so', async () => {
  serve(1234)
  const result = await loadAllRepos<{ id: number }>()
  expect(result.repos).toHaveLength(MAX_REPO_PAGES * 100)
  expect(result.truncated).toBe(true)
  expect(mockFetch).toHaveBeenCalledTimes(MAX_REPO_PAGES)
})

it('fetches once for a small account', async () => {
  serve(7)
  const result = await loadAllRepos<{ id: number }>()
  expect(result.repos).toHaveLength(7)
  expect(mockFetch).toHaveBeenCalledTimes(1)
})

it('stops on 401 so the re-auth flow can take over', async () => {
  serve(812, 401)
  const result = await loadAllRepos<{ id: number }>()
  expect(result.unauthorized).toBe(true)
  expect(mockFetch).toHaveBeenCalledTimes(1)
})
