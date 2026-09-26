'use client'

import { useState, useEffect, useMemo, useRef } from 'react'
import { useSession, signIn, signOut } from 'next-auth/react'
import { useTranslations } from 'next-intl'
import { loadAllRepos } from '@/lib/github-repos'

export interface GitHubRepo {
  id: number
  name: string
  fullName: string
  owner: string
  defaultBranch: string
  description?: string | null
  private: boolean
  updatedAt: string
  isOrg?: boolean
}

interface GitHubRepoListProps {
  onRepoSelect: (repo: GitHubRepo) => void
  selectedRepoId?: number
  selectedRepoFullName?: string
  className?: string
  /** Stretch the list to fill a height-bounded parent instead of capping it at max-h-96. */
  fill?: boolean
}

type SortOption = 'updated' | 'name' | 'created'
// 'owner:<login>' narrows the list to one account or organization
type FilterOption = 'all' | 'personal' | 'organization' | `owner:${string}`

export function GitHubRepoList({ onRepoSelect, selectedRepoId, selectedRepoFullName, className, fill = false }: GitHubRepoListProps) {
  const { data: session } = useSession()
  const t = useTranslations('github.repoList')
  const [repos, setRepos] = useState<GitHubRepo[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [truncated, setTruncated] = useState(false)
  // Expected total while the remaining pages are still loading
  const [loadingMore, setLoadingMore] = useState<number | null>(null)
  const [searchQuery, setSearchQuery] = useState('')
  const [sortBy, setSortBy] = useState<SortOption>('updated')
  const [filterBy, setFilterBy] = useState<FilterOption>('all')
  const listRef = useRef<HTMLDivElement>(null)

  // Fetch repositories
  useEffect(() => {
    if (session) {
      fetchRepos()
    }
  }, [session])

  // Select repo from URL when repos are loaded
  useEffect(() => {
    if (selectedRepoFullName && repos.length > 0) {
      const matchingRepo = repos.find(r => `${r.owner}/${r.name}` === selectedRepoFullName)
      if (matchingRepo && matchingRepo.id !== selectedRepoId) {
        onRepoSelect(matchingRepo)
      }
    }
  }, [repos, selectedRepoFullName, selectedRepoId, onRepoSelect])

  const fetchRepos = async () => {
    setLoading(true)
    setLoadingMore(null)
    setError(null)
    try {
      // Show the first page as soon as it arrives; the rest fill in behind it
      const result = await loadAllRepos<GitHubRepo>((loaded, expected) => {
        setRepos(loaded)
        setLoading(false)
        setLoadingMore(loaded.length < expected ? expected : null)
      })
      // fetchGitHubAPI already triggered re-auth flow on 401
      if (result.unauthorized) return
      setRepos(result.repos)
      setTruncated(result.truncated)
    } catch (err) {
      console.error('Fetch error:', err)
      setError(err instanceof Error ? err.message : 'An error occurred')
      setRepos([])
    } finally {
      setLoading(false)
      setLoadingMore(null)
    }
  }

  // Filter and sort repositories
  const filteredAndSortedRepos = useMemo(() => {
    let filtered = repos

    // Apply type filter
    if (filterBy !== 'all') {
      filtered = filtered.filter(repo => {
        if (filterBy === 'personal') {
          return !repo.isOrg
        } else if (filterBy === 'organization') {
          return repo.isOrg
        } else if (filterBy.startsWith('owner:')) {
          return repo.owner === filterBy.slice('owner:'.length)
        }
        return true
      })
    }

    // Apply search filter
    if (searchQuery) {
      const query = searchQuery.toLowerCase()
      filtered = filtered.filter(repo =>
        `${repo.owner}/${repo.name}`.toLowerCase().includes(query) ||
        (repo.description && repo.description.toLowerCase().includes(query))
      )
    }

    // Apply sorting
    const sorted = [...filtered].sort((a, b) => {
      switch (sortBy) {
        case 'name':
          return a.name.localeCompare(b.name)
        case 'created':
          // Assuming repos are sorted by ID (older repos have lower IDs)
          return a.id - b.id
        case 'updated':
        default:
          return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
      }
    })

    return sorted
  }, [repos, searchQuery, sortBy, filterBy])

  // Count repos by type
  const repoStats = useMemo(() => {
    const personal = repos.filter(r => !r.isOrg).length
    const organization = repos.filter(r => r.isOrg).length
    return { personal, organization, total: repos.length }
  }, [repos])

  // Owners (the user and each organization) with repo counts, most repos first
  const owners = useMemo(() => {
    const counts = new Map<string, number>()
    for (const r of repos) counts.set(r.owner, (counts.get(r.owner) ?? 0) + 1)
    return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
  }, [repos])

  const isSelected = (repo: GitHubRepo) =>
    selectedRepoId === repo.id || (!!selectedRepoFullName && selectedRepoFullName === `${repo.owner}/${repo.name}`)

  // Keep the selected repo visible when it was restored from the URL
  useEffect(() => {
    listRef.current?.querySelector('[data-selected="true"]')?.scrollIntoView({ block: 'nearest' })
  }, [repos.length, selectedRepoFullName])

  if (!session) {
    return null
  }

  const selectClass = "min-w-0 flex-1 text-sm px-2 py-1 border border-[var(--ds-border)] rounded-md bg-[var(--ds-bg)] text-[var(--ds-fg)] focus:outline-none focus:ring-2 focus:ring-[var(--ds-ring)]"

  return (
    <div className={`${fill ? 'flex flex-col min-h-0' : ''} ${className ?? ''}`}>
      {/* Search and Filter Controls */}
      <div className="mb-2 space-y-2">
        <input
          type="search"
          placeholder={t('search')}
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          onKeyDown={(e) => {
            // Enter opens the first match, so a repo can be picked from the keyboard alone
            if (e.key === 'Enter' && filteredAndSortedRepos.length > 0) {
              e.preventDefault()
              onRepoSelect(filteredAndSortedRepos[0])
            }
          }}
          autoFocus={fill}
          className="w-full px-3 py-2 text-sm border border-[var(--ds-border)] rounded-md bg-[var(--ds-bg)] text-[var(--ds-fg)] focus:outline-none focus:ring-2 focus:ring-[var(--ds-ring)]"
        />

        <div className="flex items-center gap-2">
          <label className="sr-only">{t('show')}</label>
          <select
            value={filterBy}
            onChange={(e) => setFilterBy(e.target.value as FilterOption)}
            className={selectClass}
            aria-label={t('show')}
          >
            <option value="all">{t('allRepos')} ({repoStats.total})</option>
            <option value="personal">{t('personalOnly')} ({repoStats.personal})</option>
            <option value="organization">{t('organizationOnly')} ({repoStats.organization})</option>
            {owners.length > 1 && (
              <optgroup label={t('owner')}>
                {owners.map(([owner, count]) => (
                  <option key={owner} value={`owner:${owner}`}>{owner} ({count})</option>
                ))}
              </optgroup>
            )}
          </select>
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as SortOption)}
            className={selectClass}
            aria-label={t('sort')}
          >
            <option value="updated">{t('recentlyUpdated')}</option>
            <option value="name">{t('name')}</option>
            <option value="created">{t('createdDate')}</option>
          </select>
        </div>

        <div className="flex items-center justify-between gap-2 text-xs text-[var(--ds-fg-muted)]">
          <span>
            {loading || error ? '' : loadingMore !== null ? `${t('loadingMore')} ${repos.length} / ${loadingMore}` : `${t('showing')} ${filteredAndSortedRepos.length} ${t('of')} ${repos.length} ${t('repositories')}${truncated ? ` ${t('truncated')}` : ''}`}
          </span>
          <button
            onClick={async () => {
              // Sign out first, then sign in again to force re-authorization
              await signOut({ redirect: false })
              signIn('github', {
                callbackUrl: window.location.href,
              })
            }}
            className="shrink-0 underline hover:text-[var(--ds-primary)] cursor-pointer"
            title="Re-authorize to update repository access permissions"
          >
            {t('reauthorizeAccess')}
          </button>
        </div>
        {!loading && repos.length > 0 && repoStats.organization === 0 && (
          <div className="text-xs text-amber-600 dark:text-amber-400">
            {t('noOrgReposWarning')}
          </div>
        )}
      </div>

      {/* Repository List */}
      <div className={`bg-[var(--ds-bg)] rounded-lg border border-[var(--ds-border)] overflow-hidden ${fill ? 'flex-1 min-h-0 flex flex-col' : ''}`}>
        {loading ? (
          <div className="p-4 text-center text-[var(--ds-fg-muted)]">{t('loading')}</div>
        ) : error ? (
          <div className="p-4 text-center text-red-500">{error}</div>
        ) : filteredAndSortedRepos.length === 0 ? (
          <div className="p-4 text-center text-[var(--ds-fg-muted)]">
            {searchQuery ? t('noReposMatchingSearch') : t('noReposFound')}
          </div>
        ) : (
          <div
            ref={listRef}
            className={`divide-y divide-[var(--ds-border)] overflow-y-auto ${fill ? 'flex-1 min-h-0' : 'max-h-96'}`}
          >
            {filteredAndSortedRepos.map((repo) => (
              <button
                key={repo.id}
                onClick={() => onRepoSelect(repo)}
                data-selected={isSelected(repo)}
                title={repo.description ?? undefined}
                className={`w-full text-left px-3 py-2 hover:bg-[var(--ds-surface)] transition-colors cursor-pointer border-l-4 ${
                  isSelected(repo) ? 'bg-[var(--ds-surface)] border-[var(--ds-primary)]' : 'border-transparent'
                }`}
              >
                <div className="flex items-baseline gap-2 min-w-0">
                  <span className="font-medium text-sm text-[var(--ds-fg)] truncate">
                    {repo.name}
                  </span>
                  {repo.private && (
                    <span className="shrink-0 text-[10px] px-1.5 py-0.5 bg-[var(--ds-surface-2)] text-[var(--ds-fg-muted)] rounded">
                      {t('private')}
                    </span>
                  )}
                  <span className="ml-auto shrink-0 text-xs text-[var(--ds-fg-muted)]">
                    {new Date(repo.updatedAt).toLocaleDateString()}
                  </span>
                </div>
                <div className="text-xs text-[var(--ds-fg-muted)] truncate">
                  {repo.owner}
                  {repo.description && <> · {repo.description}</>}
                </div>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
