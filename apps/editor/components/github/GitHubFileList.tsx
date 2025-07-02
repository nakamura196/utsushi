'use client'

import { useState, useEffect } from 'react'
import { useTranslations } from 'next-intl'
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

interface PaginationInfo {
  page: number
  perPage: number
  totalFiles: number
  totalPages: number
  hasNext: boolean
  hasPrev: boolean
}

export function GitHubFileList({ 
  repo, 
  onFileSelect, 
  fileFilter = (file) => file.type === 'dir' || file.name.toLowerCase().endsWith('.xml'),
  className 
}: GitHubFileListProps) {
  const t = useTranslations('GitHubBrowser')
  const [files, setFiles] = useState<GitHubFile[]>([])
  const [currentPath, setCurrentPath] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [searchQuery, setSearchQuery] = useState('')
  const [pathHistory, setPathHistory] = useState<string[]>([])
  const [pagination, setPagination] = useState<PaginationInfo | null>(null)
  const [currentPage, setCurrentPage] = useState(1)
  const [debouncedSearch, setDebouncedSearch] = useState('')
  const [apiMethod, setApiMethod] = useState<string | null>(null)

  useEffect(() => {
    fetchFiles('', 1)
    setPathHistory([])
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [repo])

  // Debounce search to avoid too many API calls
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchQuery)
    }, 300)
    return () => clearTimeout(timer)
  }, [searchQuery])

  // Refetch when search changes
  useEffect(() => {
    if (debouncedSearch !== undefined) {
      fetchFiles(currentPath, 1)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debouncedSearch])

  const fetchFiles = async (path: string, page: number = 1) => {
    setLoading(true)
    setError(null)
    try {
      const searchParam = debouncedSearch ? `&search=${encodeURIComponent(debouncedSearch)}` : ''
      const response = await fetch(
        `/api/github/files?owner=${repo.owner}&repo=${repo.name}${path ? `&path=${path}` : ''}&page=${page}&perPage=100${searchParam}`
      )
      
      if (!response.ok) throw new Error('Failed to fetch files')
      
      const data = await response.json()
      
      // Handle different response formats
      let fileList = []
      let paginationInfo = null
      let method = null
      if (Array.isArray(data)) {
        fileList = data
      } else if (data.files && Array.isArray(data.files)) {
        fileList = data.files
        paginationInfo = data.pagination
        method = data.method
      } else if (data.type === 'file') {
        // Single file response - this shouldn't happen for directory listing
        return
      }
      
      const filteredFiles = fileList.filter(fileFilter)
      
      setFiles(filteredFiles)
      setCurrentPath(path)
      setPagination(paginationInfo)
      setCurrentPage(page)
      setApiMethod(method)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'An error occurred')
      setFiles([])
      setPagination(null)
    } finally {
      setLoading(false)
    }
  }

  const handleFileClick = (file: GitHubFile) => {
    if (file.type === 'dir') {
      setPathHistory([...pathHistory, currentPath])
      fetchFiles(file.path, 1)
      setSearchQuery('') // Clear search when navigating
    } else {
      onFileSelect(file)
    }
  }

  const handleBackClick = () => {
    if (pathHistory.length > 0) {
      const newHistory = [...pathHistory]
      const previousPath = newHistory.pop()!
      setPathHistory(newHistory)
      fetchFiles(previousPath, 1)
      setSearchQuery('') // Clear search when navigating
    }
  }

  const handlePageChange = (page: number) => {
    fetchFiles(currentPath, page)
  }

  // Files are now filtered server-side, so we use them directly
  const filteredFiles = files

  return (
    <div className={className}>
      {/* Current path display */}
      <div className="mb-4">
        <h3 className="text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
          {t('filesIn')} {repo.name}
          {currentPath && (
            <span className="text-gray-500 dark:text-gray-400">
              {' '}/ {currentPath}
            </span>
          )}
        </h3>

        {/* Search */}
        <div className="relative">
          <input
            type="text"
            placeholder="Search files..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full px-3 py-2 text-sm border border-gray-300 dark:border-gray-600 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 dark:bg-gray-800 dark:text-gray-200"
          />
          {loading && searchQuery && (
            <div className="absolute right-2 top-2">
              <svg className="animate-spin h-5 w-5 text-gray-500" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
              </svg>
            </div>
          )}
        </div>
        
        {/* API Method Indicator */}
        {apiMethod === 'tree-api' && pagination && (
          <div className="mt-2 text-xs text-amber-600 dark:text-amber-400">
            Using enhanced API for large directory ({pagination.totalFiles} total files)
          </div>
        )}
      </div>

      {/* File list */}
      <div className="bg-white dark:bg-gray-800 rounded-lg shadow-md overflow-hidden">
        {/* Back button */}
        {currentPath && (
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
        
        {loading ? (
          <div className="p-4 text-center text-gray-500">{t('loadingFiles')}</div>
        ) : error ? (
          <div className="p-4 text-center text-red-500">{error}</div>
        ) : filteredFiles.length === 0 ? (
          <div className="p-4 text-center text-gray-500">
            {searchQuery ? `No files found matching "${searchQuery}"` : t('noFilesFound')}
            {searchQuery && pagination && pagination.totalFiles > 0 && (
              <div className="mt-2 text-sm">
                Try adjusting your search terms
              </div>
            )}
          </div>
        ) : (
          <div className="divide-y divide-gray-200 dark:divide-gray-700 max-h-96 overflow-y-auto">
            {filteredFiles.map((file) => (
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
                    <span className="text-sm font-medium text-gray-900 dark:text-white">
                      {file.name}
                    </span>
                  </div>
                  {file.type === 'file' && (
                    <span className="text-xs text-blue-600 dark:text-blue-400">
                      {file.size ? `${(file.size / 1024).toFixed(1)} KB` : 'Select'}
                    </span>
                  )}
                </div>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Results count */}
      {!loading && !error && filteredFiles.length > 0 && searchQuery && (
        <div className="mt-2 text-xs text-gray-500 dark:text-gray-400 text-right">
          Showing {filteredFiles.length} of {files.length} files
        </div>
      )}

      {/* Pagination */}
      {!loading && !error && pagination && pagination.totalPages > 1 && (
        <div className="mt-4 flex items-center justify-between">
          <div className="text-sm text-gray-500 dark:text-gray-400">
            {t('page')} {pagination.page} {t('of')} {pagination.totalPages} ({pagination.totalFiles} {t('files')})
          </div>
          <div className="flex items-center space-x-2">
            <button
              onClick={() => handlePageChange(currentPage - 1)}
              disabled={!pagination.hasPrev}
              className="px-3 py-1 text-sm border border-gray-300 dark:border-gray-600 rounded-md disabled:opacity-50 disabled:cursor-not-allowed hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors"
            >
              {t('previous')}
            </button>
            <button
              onClick={() => handlePageChange(currentPage + 1)}
              disabled={!pagination.hasNext}
              className="px-3 py-1 text-sm border border-gray-300 dark:border-gray-600 rounded-md disabled:opacity-50 disabled:cursor-not-allowed hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors"
            >
              {t('next')}
            </button>
          </div>
        </div>
      )}
    </div>
  )
}