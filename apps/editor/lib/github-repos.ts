import { fetchGitHubAPI } from './github-fetch'

// Upper bound on pages fetched (100 repos each).
export const MAX_REPO_PAGES = 10
// At most MAX_REPO_PAGES - 1 requests after the first, so fetch them all at once
const CONCURRENCY = MAX_REPO_PAGES

export interface RepoPage<T> {
  repos: T[]
  page: number
  lastPage: number
}

export interface LoadReposResult<T> {
  repos: T[]
  truncated: boolean
  unauthorized: boolean
}

async function fetchPage<T>(page: number): Promise<RepoPage<T> | 'unauthorized'> {
  const response = await fetchGitHubAPI(`/api/github/repos?page=${page}`)
  if (response.status === 401) return 'unauthorized'
  if (!response.ok) {
    throw new Error(`Failed to fetch repositories: ${response.status}`)
  }
  const data = await response.json()
  return {
    repos: Array.isArray(data.repos) ? data.repos : [],
    page: data.page ?? page,
    lastPage: data.lastPage ?? page,
  }
}

/**
 * Load the user's repositories: the first page, then the remaining pages in parallel.
 * `onProgress` is called with everything loaded so far (in page order) and the
 * expected total, so a list can be shown before all pages arrive.
 */
export async function loadAllRepos<T extends { id: number }>(
  onProgress?: (repos: T[], expected: number) => void,
): Promise<LoadReposResult<T>> {
  const first = await fetchPage<T>(1)
  if (first === 'unauthorized') return { repos: [], truncated: false, unauthorized: true }

  const lastPage = Math.min(first.lastPage, MAX_REPO_PAGES)
  const truncated = first.lastPage > MAX_REPO_PAGES
  // Estimate: full pages up to the last one
  const expected = lastPage * 100
  const pages: T[][] = [first.repos]
  const collect = () => {
    // Pages can overlap if a repo moves while paging; keep the first occurrence
    const seen = new Set<number>()
    return pages.flat().filter(r => (seen.has(r.id) ? false : (seen.add(r.id), true)))
  }
  onProgress?.(collect(), lastPage > 1 ? expected : first.repos.length)

  const remaining = Array.from({ length: lastPage - 1 }, (_, i) => i + 2)
  let unauthorized = false
  const worker = async () => {
    for (let page = remaining.shift(); page !== undefined && !unauthorized; page = remaining.shift()) {
      const result = await fetchPage<T>(page)
      if (result === 'unauthorized') {
        unauthorized = true
        return
      }
      pages[page - 1] = result.repos
      onProgress?.(collect(), expected)
    }
  }
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, remaining.length) }, worker))

  return { repos: collect(), truncated, unauthorized }
}
