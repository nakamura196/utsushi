'use client'

import { useState, useEffect, useMemo } from 'react'
import { useSession, signIn, signOut } from 'next-auth/react'
import { useTranslations } from 'next-intl'
import { fetchGitHubAPI } from '@/lib/github-fetch'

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
}

type SortOption = 'updated' | 'name' | 'created'
type FilterOption = 'all' | 'personal' | 'organization'

export function GitHubRepoList({ onRepoSelect, selectedRepoId, selectedRepoFullName, className }: GitHubRepoListProps) {
  const { data: session } = useSession()
  const t = useTranslations('github.repoList')
  const [repos, setRepos] = useState<GitHubRepo[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [searchQuery, setSearchQuery] = useState('')
  const [sortBy, setSortBy] = useState<SortOption>('updated')
  const [filterBy, setFilterBy] = useState<FilterOption>('all')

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
    setError(null)
    try {
      const response = await fetchGitHubAPI('/api/github/repos')

      if (response.status === 401) {
        // fetchGitHubAPI already triggered re-auth flow
        return
      }

      if (!response.ok) {
        const errorData = await response.text()
        console.error('API Error:', response.status, errorData)
        throw new Error(`Failed to fetch repositories: ${response.status}`)
      }
      
      const data = await response.json()
      console.log('API Response:', data)
      const reposArray = data.repos || data
      setRepos(Array.isArray(reposArray) ? reposArray : [])
    } catch (err) {
      console.error('Fetch error:', err)
      setError(err instanceof Error ? err.message : 'An error occurred')
      setRepos([])
    } finally {
      setLoading(false)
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
        }
        return true
      })
    }

    // Apply search filter
    if (searchQuery) {
      const query = searchQuery.toLowerCase()
      filtered = filtered.filter(repo => 
        repo.name.toLowerCase().includes(query) ||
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

  if (!session) {
    return null
  }

  return (
    <div className={className}>
      {/* Repository Stats and Re-authorization */}
      <div className="mb-4 p-3 bg-[var(--ds-surface)] rounded-lg">
        <div className="flex items-center justify-between">
          <div className="text-sm text-[var(--ds-fg-muted)]">
            <span className="font-medium">{repoStats.total}</span> {t('reposFound')}
            ({repoStats.personal} {t('personal')}, {repoStats.organization} {t('organization')})
          </div>
          <button
            onClick={async () => {
              // Sign out first, then sign in again to force re-authorization
              await signOut({ redirect: false })
              signIn('github', {
                callbackUrl: window.location.href,
              })
            }}
            className="text-xs px-3 py-1 bg-[var(--ds-surface)]0 hover:bg-[var(--ds-primary)] text-white rounded-md transition-colors"
            title="Re-authorize to update repository access permissions"
          >
            {t('reauthorizeAccess')}
          </button>
        </div>
        {repoStats.organization === 0 && (
          <div className="mt-2 text-xs text-amber-600 dark:text-amber-400">
            {t('noOrgReposWarning')}
          </div>
        )}
      </div>

      {/* Search and Filter Controls */}
      <div className="mb-4 space-y-3">
        <input
          type="text"
          placeholder={t('search')}
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          className="w-full px-3 py-2 text-sm border border-[var(--ds-border)] rounded-md focus:outline-none focus:ring-2 focus:ring-[var(--ds-ring)] dark:bg-[var(--ds-surface-2)] dark:text-[var(--ds-fg)]"
        />
        
        <div className="flex items-center gap-4">
          <div className="flex items-center gap-2">
            <label className="text-sm text-[var(--ds-fg-muted)]">{t('show')}</label>
            <select
              value={filterBy}
              onChange={(e) => setFilterBy(e.target.value as FilterOption)}
              className="text-sm px-2 py-1 border border-[var(--ds-border)] rounded-md focus:outline-none focus:ring-2 focus:ring-[var(--ds-ring)] dark:bg-[var(--ds-surface-2)] dark:text-[var(--ds-fg)]"
            >
              <option value="all">{t('allRepos')}</option>
              <option value="personal">{t('personalOnly')}</option>
              <option value="organization">{t('organizationOnly')}</option>
            </select>
          </div>
          
          <div className="flex items-center gap-2">
            <label className="text-sm text-[var(--ds-fg-muted)]">{t('sort')}</label>
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortOption)}
              className="text-sm px-2 py-1 border border-[var(--ds-border)] rounded-md focus:outline-none focus:ring-2 focus:ring-[var(--ds-ring)] dark:bg-[var(--ds-surface-2)] dark:text-[var(--ds-fg)]"
            >
              <option value="updated">{t('recentlyUpdated')}</option>
              <option value="name">{t('name')}</option>
              <option value="created">{t('createdDate')}</option>
            </select>
          </div>
        </div>
      </div>

      {/* Repository List */}
      <div className="bg-[var(--ds-bg)] rounded-lg shadow-md overflow-hidden">
        {loading ? (
          <div className="p-4 text-center text-[var(--ds-fg-muted)]">{t('loading')}</div>
        ) : error ? (
          <div className="p-4 text-center text-red-500">{error}</div>
        ) : filteredAndSortedRepos.length === 0 ? (
          <div className="p-4 text-center text-[var(--ds-fg-muted)]">
            {searchQuery ? t('noReposMatchingSearch') : t('noReposFound')}
          </div>
        ) : (
          <div className="divide-y divide-gray-200 dark:divide-gray-700 max-h-96 overflow-y-auto">
            {filteredAndSortedRepos.map((repo) => (
              <button
                key={repo.id}
                onClick={() => onRepoSelect(repo)}
                className={`w-full text-left p-4 hover:bg-[var(--ds-surface)] transition-colors cursor-pointer ${
                  selectedRepoId === repo.id || (selectedRepoFullName && selectedRepoFullName === `${repo.owner}/${repo.name}`) ? 'bg-[var(--ds-surface)] dark:bg-[var(--ds-surface)]' : ''
                }`}
              >
                <div className="flex items-start justify-between">
                  <div className="flex-1">
                    <div className="flex items-center gap-2">
                      <span className="font-medium text-[var(--ds-fg)]">
                        {repo.name}
                      </span>
                      {repo.isOrg && (
                        <span className="text-xs px-2 py-0.5 bg-[var(--ds-surface-2)] dark:bg-[var(--ds-surface-2)] text-[var(--ds-primary)] dark:text-[var(--ds-primary)] rounded">
                          {t('organizationBadge')}
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-[var(--ds-fg-muted)] mt-0.5">
                      {repo.owner} / {repo.name}
                    </div>
                    {repo.description && (
                      <div className="text-sm text-[var(--ds-fg-muted)] mt-1 line-clamp-2">
                        {repo.description}
                      </div>
                    )}
                    <div className="flex items-center gap-3 mt-2">
                      <span className="text-xs text-[var(--ds-fg-muted)]">
                        {t('updated')} {new Date(repo.updatedAt).toLocaleDateString()}
                      </span>
                      {repo.private && (
                        <span className="text-xs px-2 py-0.5 bg-[var(--ds-surface-2)] text-[var(--ds-fg-muted)] rounded">
                          {t('private')}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Results count */}
      {!loading && !error && filteredAndSortedRepos.length > 0 && (
        <div className="mt-2 text-xs text-[var(--ds-fg-muted)] text-right">
          {t('showing')} {filteredAndSortedRepos.length} {t('of')} {repos.length} {t('repositories')}
        </div>
      )}
    </div>
  )
}