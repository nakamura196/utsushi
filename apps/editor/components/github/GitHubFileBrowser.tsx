'use client'

import { useState, useEffect, useMemo } from 'react'
import { useSession } from 'next-auth/react'

interface Repo {
  id: number
  name: string
  fullName: string
  owner: string
  defaultBranch: string
  private: boolean
  updatedAt: string
}

interface FileItem {
  name: string
  path: string
  type: 'file' | 'dir'
  size?: number
  sha: string
}

interface GitHubFileBrowserProps {
  onFileSelect: (owner: string, repo: string, path: string, content: string) => void
}

const ITEMS_PER_PAGE = 20

export function GitHubFileBrowser({ onFileSelect }: GitHubFileBrowserProps) {
  const { data: session } = useSession()
  const [repos, setRepos] = useState<Repo[]>([])
  const [selectedRepo, setSelectedRepo] = useState<Repo | null>(null)
  const [files, setFiles] = useState<FileItem[]>([])
  const [currentPath, setCurrentPath] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [searchQuery, setSearchQuery] = useState('')
  const [currentPage, setCurrentPage] = useState(1)
  const [sortBy, setSortBy] = useState<'name' | 'updated'>('updated')

  // Filter and sort items
  const filteredItems = useMemo(() => {
    let items: (Repo | FileItem)[] = selectedRepo ? files : repos
    
    // Filter by search query
    if (searchQuery) {
      items = items.filter(item => {
        const name = 'name' in item ? item.name : (item as Repo).name
        return name.toLowerCase().includes(searchQuery.toLowerCase())
      })
    }

    // Sort repositories
    if (!selectedRepo && sortBy) {
      items = [...items].sort((a, b) => {
        const repoA = a as Repo
        const repoB = b as Repo
        
        if (sortBy === 'name') {
          return repoA.name.localeCompare(repoB.name)
        } else {
          return new Date(repoB.updatedAt).getTime() - new Date(repoA.updatedAt).getTime()
        }
      })
    }
    
    // Sort files (directories first, then by name)
    if (selectedRepo) {
      items = [...items].sort((a, b) => {
        const fileA = a as FileItem
        const fileB = b as FileItem
        
        if (fileA.type !== fileB.type) {
          return fileA.type === 'dir' ? -1 : 1
        }
        
        return fileA.name.localeCompare(fileB.name)
      })
    }

    return items
  }, [selectedRepo, files, repos, searchQuery, sortBy])

  const paginatedItems = useMemo(() => {
    const startIndex = (currentPage - 1) * ITEMS_PER_PAGE
    const endIndex = startIndex + ITEMS_PER_PAGE
    return filteredItems.slice(startIndex, endIndex)
  }, [filteredItems, currentPage])

  const totalPages = Math.ceil(filteredItems.length / ITEMS_PER_PAGE)

  // Reset pagination when search query changes
  useEffect(() => {
    setCurrentPage(1)
  }, [searchQuery])

  // Load repositories
  useEffect(() => {
    if (session) {
      loadRepos()
    }
  }, [session])

  const loadRepos = async () => {
    setLoading(true)
    setError(null)
    
    try {
      const response = await fetch('/api/github/repos')
      if (!response.ok) throw new Error('Failed to load repositories')
      
      const data = await response.json()
      setRepos(data.repos)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unknown error')
    } finally {
      setLoading(false)
    }
  }

  const loadFiles = async (repo: Repo, path: string = '') => {
    setLoading(true)
    setError(null)
    
    try {
      const response = await fetch(
        `/api/github/files?owner=${repo.owner}&repo=${repo.name}&path=${path}`
      )
      if (!response.ok) throw new Error('Failed to load files')
      
      const data = await response.json()
      
      if (data.type === 'directory') {
        setFiles(data.files)
        setCurrentPath(path)
      } else {
        // It's a file, decode and pass to parent
        const content = Buffer.from(data.content.content, 'base64').toString('utf-8')
        onFileSelect(repo.owner, repo.name, data.content.path, content)
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unknown error')
    } finally {
      setLoading(false)
    }
  }

  const handleRepoSelect = (repo: Repo) => {
    setSelectedRepo(repo)
    setSearchQuery('')
    setCurrentPage(1)
    loadFiles(repo)
  }

  const handleFileClick = (file: FileItem) => {
    if (!selectedRepo) return
    
    if (file.type === 'dir') {
      loadFiles(selectedRepo, file.path)
    } else if (file.name.endsWith('.xml')) {
      loadFiles(selectedRepo, file.path)
    }
  }

  const handleBack = () => {
    if (!selectedRepo) {
      setSelectedRepo(null)
      setFiles([])
    } else if (currentPath) {
      const parentPath = currentPath.split('/').slice(0, -1).join('/')
      loadFiles(selectedRepo, parentPath)
    } else {
      setSelectedRepo(null)
      setFiles([])
    }
  }

  if (!session) {
    return <div className="p-4">Please sign in to access GitHub repositories</div>
  }

  if (loading) {
    return <div className="p-4">Loading...</div>
  }

  if (error) {
    return <div className="p-4 text-red-600">Error: {error}</div>
  }

  return (
    <div className="border rounded-lg">
      <div className="sticky top-0 bg-white border-b">
        <div className="p-2 flex items-center">
          {(selectedRepo || currentPath) && (
            <button onClick={handleBack} className="mr-2 px-2 py-1 text-sm hover:bg-gray-100 rounded">
              ← Back
            </button>
          )}
          <div className="font-medium flex-1">
            {selectedRepo 
              ? `${selectedRepo.name}${currentPath ? '/' + currentPath : ''}`
              : 'Select a repository'
            }
          </div>
        </div>
        
        {/* Search box and sort options */}
        <div className="p-2 border-t space-y-2">
          <input
            type="text"
            placeholder={selectedRepo ? "Search files..." : "Search repositories..."}
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full px-3 py-2 border rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
          
          {!selectedRepo && (
            <div className="flex items-center gap-2 text-sm">
              <span className="text-gray-600">Sort by:</span>
              <button
                onClick={() => setSortBy('updated')}
                className={`px-2 py-1 rounded ${
                  sortBy === 'updated' 
                    ? 'bg-blue-100 text-blue-700' 
                    : 'hover:bg-gray-100'
                }`}
              >
                Last Updated
              </button>
              <button
                onClick={() => setSortBy('name')}
                className={`px-2 py-1 rounded ${
                  sortBy === 'name' 
                    ? 'bg-blue-100 text-blue-700' 
                    : 'hover:bg-gray-100'
                }`}
              >
                Name
              </button>
            </div>
          )}
        </div>
      </div>

      <div className="max-h-96 overflow-y-auto">
        {filteredItems.length === 0 ? (
          <div className="p-8 text-center text-gray-500">
            {searchQuery 
              ? `No ${selectedRepo ? 'files' : 'repositories'} found matching "${searchQuery}"`
              : `No ${selectedRepo ? 'files' : 'repositories'} found`
            }
          </div>
        ) : (
          <div className="divide-y">
            {!selectedRepo ? (
              // Repository list
              paginatedItems.map(repo => {
                const r = repo as Repo
                return (
                  <div
                    key={r.id}
                    className="p-3 hover:bg-gray-50 cursor-pointer flex items-center justify-between"
                    onClick={() => handleRepoSelect(r)}
                  >
                    <div>
                      <div className="font-medium">{r.name}</div>
                      <div className="text-sm text-gray-500">{r.owner}</div>
                    </div>
                    <div className="text-xs text-gray-400">
                      {new Date(r.updatedAt).toLocaleDateString()}
                    </div>
                  </div>
                )
              })
            ) : (
              // File list
              paginatedItems.map(file => {
                const f = file as FileItem
                return (
                  <div
                    key={f.sha}
                    className={`p-3 hover:bg-gray-50 flex items-center ${
                      f.type === 'file' && !f.name.endsWith('.xml') 
                        ? 'opacity-50 cursor-not-allowed' 
                        : 'cursor-pointer'
                    }`}
                    onClick={() => f.type === 'dir' || f.name.endsWith('.xml') ? handleFileClick(f) : null}
                  >
                    <span className="mr-2">
                      {f.type === 'dir' ? '📁' : '📄'}
                    </span>
                    <span className="flex-1">{f.name}</span>
                    {f.size !== undefined && (
                      <span className="text-sm text-gray-500">
                        {(f.size / 1024).toFixed(1)} KB
                      </span>
                    )}
                  </div>
                )
              })
            )}
          </div>
        )}
      </div>

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="border-t p-3 flex items-center justify-between bg-gray-50">
          <button
            onClick={() => setCurrentPage(Math.max(1, currentPage - 1))}
            disabled={currentPage === 1}
            className="px-3 py-1 text-sm bg-white border rounded disabled:opacity-50 disabled:cursor-not-allowed hover:bg-gray-100"
          >
            Previous
          </button>
          <span className="text-sm text-gray-600">
            Page {currentPage} of {totalPages} ({filteredItems.length} items)
          </span>
          <button
            onClick={() => setCurrentPage(Math.min(totalPages, currentPage + 1))}
            disabled={currentPage === totalPages}
            className="px-3 py-1 text-sm bg-white border rounded disabled:opacity-50 disabled:cursor-not-allowed hover:bg-gray-100"
          >
            Next
          </button>
        </div>
      )}
    </div>
  )
}