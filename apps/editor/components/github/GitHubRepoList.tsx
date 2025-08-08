'use client'

import { useState, useEffect, useMemo } from 'react'
import { useSession } from 'next-auth/react'

export interface GitHubRepo {
  id: number
  name: string
  fullName: string
  owner: string
  defaultBranch: string
  description?: string | null
  private: boolean
  updatedAt: string
}

interface GitHubRepoListProps {
  onRepoSelect: (repo: GitHubRepo) => void
  selectedRepoId?: number
  selectedRepoFullName?: string
  className?: string
}

type SortOption = 'updated' | 'name' | 'created'

export function GitHubRepoList({ onRepoSelect, selectedRepoId, selectedRepoFullName, className }: GitHubRepoListProps) {
  const { data: session } = useSession()
  const [repos, setRepos] = useState<GitHubRepo[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [searchQuery, setSearchQuery] = useState('')
  const [sortBy, setSortBy] = useState<SortOption>('updated')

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
      const response = await fetch('/api/github/repos')
      
      if (!response.ok) {
        throw new Error(`Failed to fetch repositories: ${response.status}`)
      }
      
      const data = await response.json()
      const reposArray = data.repos || data
      setRepos(Array.isArray(reposArray) ? reposArray : [])
    } catch (err) {
      setError(err instanceof Error ? err.message : 'An error occurred')
      setRepos([])
    } finally {
      setLoading(false)
    }
  }

  // Filter and sort repositories
  const filteredAndSortedRepos = useMemo(() => {
    let filtered = repos

    // Apply search filter
    if (searchQuery) {
      const query = searchQuery.toLowerCase()
      filtered = repos.filter(repo => 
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
  }, [repos, searchQuery, sortBy])

  if (!session) {
    return null
  }

  return (
    <div className={className}>
      {/* Search and Sort Controls */}
      <div className="mb-4 space-y-3">
        <input
          type="text"
          placeholder="Search repositories..."
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          className="w-full px-3 py-2 text-sm border border-gray-300 dark:border-gray-600 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 dark:bg-gray-800 dark:text-gray-200"
        />
        
        <div className="flex items-center gap-2">
          <label className="text-sm text-gray-600 dark:text-gray-400">Sort by:</label>
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as SortOption)}
            className="text-sm px-2 py-1 border border-gray-300 dark:border-gray-600 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 dark:bg-gray-800 dark:text-gray-200"
          >
            <option value="updated">Recently Updated</option>
            <option value="name">Name</option>
            <option value="created">Created Date</option>
          </select>
        </div>
      </div>

      {/* Repository List */}
      <div className="bg-white dark:bg-gray-800 rounded-lg shadow-md overflow-hidden">
        {loading ? (
          <div className="p-4 text-center text-gray-500">Loading repositories...</div>
        ) : error ? (
          <div className="p-4 text-center text-red-500">{error}</div>
        ) : filteredAndSortedRepos.length === 0 ? (
          <div className="p-4 text-center text-gray-500">
            {searchQuery ? 'No repositories found matching your search' : 'No repositories found'}
          </div>
        ) : (
          <div className="divide-y divide-gray-200 dark:divide-gray-700 max-h-96 overflow-y-auto">
            {filteredAndSortedRepos.map((repo) => (
              <button
                key={repo.id}
                onClick={() => onRepoSelect(repo)}
                className={`w-full text-left p-4 hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors cursor-pointer ${
                  selectedRepoId === repo.id || (selectedRepoFullName && selectedRepoFullName === `${repo.owner}/${repo.name}`) ? 'bg-blue-50 dark:bg-blue-900/20' : ''
                }`}
              >
                <div className="flex items-start justify-between">
                  <div className="flex-1">
                    <div className="font-medium text-gray-900 dark:text-white">
                      {repo.name}
                    </div>
                    {repo.description && (
                      <div className="text-sm text-gray-500 dark:text-gray-400 mt-1 line-clamp-2">
                        {repo.description}
                      </div>
                    )}
                    <div className="flex items-center gap-3 mt-2">
                      <span className="text-xs text-gray-400 dark:text-gray-500">
                        Updated: {new Date(repo.updatedAt).toLocaleDateString()}
                      </span>
                      {repo.private && (
                        <span className="text-xs px-2 py-0.5 bg-gray-200 dark:bg-gray-700 text-gray-600 dark:text-gray-400 rounded">
                          Private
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
        <div className="mt-2 text-xs text-gray-500 dark:text-gray-400 text-right">
          Showing {filteredAndSortedRepos.length} of {repos.length} repositories
        </div>
      )}
    </div>
  )
}