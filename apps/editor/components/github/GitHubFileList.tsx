'use client'

import { useState, useEffect, useCallback } from 'react'
import { useTranslations } from 'next-intl'
import { useSearchParams, useRouter, usePathname } from 'next/navigation'
import { GitHubRepo } from './GitHubRepoList'

export interface GitHubFile {
  name: string
  path: string
  type: 'file' | 'dir'
  size?: number
  sha?: string
}

interface GitHubFileListProps {
  repo: GitHubRepo
  onFileSelect: (file: GitHubFile) => void
  fileFilter?: (file: GitHubFile) => boolean
  className?: string
}

export function GitHubFileList({ 
  repo, 
  onFileSelect, 
  fileFilter = (file) => file.type === 'dir' || file.name.toLowerCase().endsWith('.xml'),
  className 
}: GitHubFileListProps) {
  const t = useTranslations('GitHubBrowser')
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()
  
  const [files, setFiles] = useState<GitHubFile[]>([])
  const [currentPath, setCurrentPath] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [pathHistory, setPathHistory] = useState<string[]>([])
  const [totalFiles, setTotalFiles] = useState(0)
  const [isTruncated, setIsTruncated] = useState(false)
  const [isSearchMode, setIsSearchMode] = useState(false)
  const [isSearching, setIsSearching] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')
  const [searchResults, setSearchResults] = useState<GitHubFile[]>([])
  const [isInitialized, setIsInitialized] = useState(false)

  // Update URL with search query
  const updateURL = (query: string) => {
    const params = new URLSearchParams(searchParams)
    if (query) {
      params.set('search', query)
    } else {
      params.delete('search')
    }
    router.replace(`${pathname}?${params.toString()}`)
  }

  const searchFiles = useCallback(async (query: string) => {
    setIsSearching(true)
    setError(null)
    try {
      const response = await fetch(
        `/api/github/search?owner=${repo.owner}&repo=${repo.name}&q=${encodeURIComponent(query)}&extension=xml`
      )
      
      if (!response.ok) throw new Error('Failed to search files')
      
      const data = await response.json()
      setSearchResults(data.files || [])
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Search failed')
      setSearchResults([])
    } finally {
      setIsSearching(false)
    }
  }, [repo.owner, repo.name])

  // Initialize from URL parameters
  useEffect(() => {
    const urlSearch = searchParams.get('search')
    if (urlSearch && !isInitialized) {
      setSearchQuery(urlSearch)
      setIsSearchMode(true)
      searchFiles(urlSearch)
      setIsInitialized(true)
    }
  }, [searchParams, isInitialized, searchFiles])

  useEffect(() => {
    if (!isInitialized) {
      fetchFiles('')
      setPathHistory([])
      setIsInitialized(true)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [repo])

  // Handle search when user presses Enter
  const handleSearch = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' && searchQuery.trim()) {
      searchFiles(searchQuery.trim())
      updateURL(searchQuery.trim())
    }
  }

  const fetchFiles = async (path: string) => {
    setLoading(true)
    setError(null)
    try {
      const response = await fetch(
        `/api/github/files?owner=${repo.owner}&repo=${repo.name}${path ? `&path=${path}` : ''}`
      )
      
      if (!response.ok) throw new Error('Failed to fetch files')
      
      const data = await response.json()
      
      // Handle different response formats
      let fileList = []
      if (Array.isArray(data)) {
        // Old format
        fileList = data
        setTotalFiles(fileList.length)
        setIsTruncated(false)
      } else if (data.files && Array.isArray(data.files)) {
        // New format
        fileList = data.files
        setTotalFiles(data.totalFiles || fileList.length)
        setIsTruncated(data.truncated || false)
      } else if (data.type === 'file') {
        // Single file response - this shouldn't happen for directory listing
        return
      }
      
      const filteredFiles = fileList.filter(fileFilter)
      
      setFiles(filteredFiles)
      setCurrentPath(path)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'An error occurred')
      setFiles([])
      setTotalFiles(0)
      setIsTruncated(false)
    } finally {
      setLoading(false)
    }
  }

  const handleFileClick = (file: GitHubFile) => {
    if (file.type === 'dir' && !isSearchMode) {
      setPathHistory([...pathHistory, currentPath])
      fetchFiles(file.path)
    } else {
      onFileSelect(file)
    }
  }

  const exitSearchMode = () => {
    setIsSearchMode(false)
    setSearchQuery('')
    setSearchResults([])
    setIsSearching(false)
    updateURL('') // Clear search from URL
  }

  const handleBackClick = () => {
    if (pathHistory.length > 0) {
      const newHistory = [...pathHistory]
      const previousPath = newHistory.pop()!
      setPathHistory(newHistory)
      fetchFiles(previousPath)
    }
  }

  // Use search results when in search mode, otherwise use directory files
  const displayFiles = isSearchMode ? searchResults : files

  return (
    <div className={className}>
      {/* Header */}
      <div className="mb-4">
        {!isSearchMode ? (
          <>
            {/* Directory View Header */}
            <div className="flex items-center justify-between mb-2">
              <h3 className="text-sm font-medium text-gray-700 dark:text-gray-300">
                {t('filesIn')} {repo.name}
                {currentPath && (
                  <span className="text-gray-500 dark:text-gray-400">
                    {' '}/ {currentPath}
                  </span>
                )}
              </h3>
              <button
                onClick={() => {
                  setIsSearchMode(true)
                  // Keep existing search query from URL if any
                  const urlSearch = searchParams.get('search')
                  if (urlSearch) {
                    setSearchQuery(urlSearch)
                  }
                }}
                className="px-3 py-1 text-sm text-gray-600 dark:text-gray-300 border border-gray-300 dark:border-gray-600 rounded-md hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors"
              >
                <svg className="w-4 h-4 inline mr-1" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                </svg>
                {t('searchFiles')}
              </button>
            </div>
            
            {/* Directory Info */}
            {isTruncated && (
              <div className="text-xs text-amber-600 dark:text-amber-400">
                Showing first 1,000 of {totalFiles.toLocaleString()} files
              </div>
            )}
          </>
        ) : (
          <>
            {/* Search Mode Header */}
            <div className="flex items-center gap-2 mb-2">
              <button
                onClick={exitSearchMode}
                className="p-1 text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 rounded"
              >
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
              <div className="flex-1 relative">
                <input
                  type="text"
                  placeholder={t('searchPlaceholder')}
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  onKeyDown={handleSearch}
                  className="w-full px-3 py-2 text-sm border border-gray-300 dark:border-gray-600 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 dark:bg-gray-800 dark:text-gray-200"
                  autoFocus
                />
                {isSearching && (
                  <div className="absolute right-2 top-2">
                    <svg className="animate-spin h-5 w-5 text-gray-500" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                    </svg>
                  </div>
                )}
              </div>
            </div>
            
            {/* Search Info */}
            {searchResults.length > 0 && (
              <div className="text-xs text-gray-600 dark:text-gray-400">
                Found {searchResults.length} files matching &quot;{searchQuery}&quot;
              </div>
            )}
            {searchQuery && !isSearching && searchResults.length === 0 && (
              <div className="text-xs text-gray-600 dark:text-gray-400">
                No files found. Press Enter to search.
              </div>
            )}
          </>
        )}
      </div>

      {/* File list */}
      <div className="bg-white dark:bg-gray-800 rounded-lg shadow-md overflow-hidden">
        {/* Back button - only show in directory mode */}
        {!isSearchMode && currentPath && (
          <button
            onClick={handleBackClick}
            className="w-full text-left p-3 hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors border-b border-gray-200 dark:border-gray-700"
          >
            <div className="flex items-center text-gray-600 dark:text-gray-300">
              <svg className="w-4 h-4 mr-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 19l-7-7m0 0l7-7m-7 7h18" />
              </svg>
              {t('back')}
            </div>
          </button>
        )}
        
        {loading && !isSearchMode ? (
          <div className="p-4 text-center text-gray-500">{t('loadingFiles')}</div>
        ) : error ? (
          <div className="p-4 text-center text-red-500">{error}</div>
        ) : displayFiles.length === 0 ? (
          <div className="p-4 text-center text-gray-500">
            {isSearchMode ? 
              (searchQuery ? t('searchNoResults') : t('searchEmpty')) : 
              t('noFilesFound')
            }
          </div>
        ) : (
          <div className="divide-y divide-gray-200 dark:divide-gray-700 max-h-96 overflow-y-auto">
            {displayFiles.map((file) => (
              <button
                key={file.path}
                onClick={() => handleFileClick(file)}
                className="w-full text-left p-3 hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors"
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center">
                    {file.type === 'dir' ? (
                      <svg className="w-4 h-4 mr-2 text-blue-500" fill="currentColor" viewBox="0 0 20 20">
                        <path d="M2 6a2 2 0 012-2h5l2 2h5a2 2 0 012 2v6a2 2 0 01-2 2H4a2 2 0 01-2-2V6z" />
                      </svg>
                    ) : (
                      <svg className="w-4 h-4 mr-2 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                      </svg>
                    )}
                    <div>
                      <span className="text-sm font-medium text-gray-900 dark:text-white">
                        {file.name}
                      </span>
                      {isSearchMode && file.path && (
                        <div className="text-xs text-gray-500 dark:text-gray-400">
                          {file.path}
                        </div>
                      )}
                    </div>
                  </div>
                  {file.type === 'file' && (
                    <span className="text-xs text-blue-600 dark:text-blue-400">
                      {file.size && file.size > 0 ? `${(file.size / 1024).toFixed(1)} KB` : 'Select'}
                    </span>
                  )}
                </div>
              </button>
            ))}
          </div>
        )}
      </div>

    </div>
  )
}