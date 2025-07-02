'use client'

import { useState, useEffect, useMemo } from 'react'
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
  const [files, setFiles] = useState<GitHubFile[]>([])
  const [currentPath, setCurrentPath] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [searchQuery, setSearchQuery] = useState('')
  const [pathHistory, setPathHistory] = useState<string[]>([])

  useEffect(() => {
    fetchFiles('')
    setPathHistory([])
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [repo])

  const fetchFiles = async (path: string) => {
    setLoading(true)
    setError(null)
    try {
      const response = await fetch(
        `/api/github/files?owner=${repo.owner}&repo=${repo.name}${path ? `&path=${path}` : ''}`
      )
      
      if (!response.ok) throw new Error('Failed to fetch files')
      
      const data = await response.json()
      console.log('GitHub files API response:', data)
      
      // Handle different response formats
      let fileList = []
      if (Array.isArray(data)) {
        fileList = data
      } else if (data.files && Array.isArray(data.files)) {
        fileList = data.files
      } else if (data.type === 'file') {
        // Single file response - this shouldn't happen for directory listing
        console.warn('Received single file response for directory listing')
        return
      }
      
      console.log('Files before filter:', fileList)
      const filteredFiles = fileList.filter(fileFilter)
      console.log('Files after filter:', filteredFiles)
      
      setFiles(filteredFiles)
      setCurrentPath(path)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'An error occurred')
      setFiles([])
    } finally {
      setLoading(false)
    }
  }

  const handleFileClick = (file: GitHubFile) => {
    if (file.type === 'dir') {
      setPathHistory([...pathHistory, currentPath])
      fetchFiles(file.path)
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
      fetchFiles(previousPath)
      setSearchQuery('') // Clear search when navigating
    }
  }

  // Filter files based on search
  const filteredFiles = useMemo(() => {
    if (!searchQuery) return files
    
    const query = searchQuery.toLowerCase()
    return files.filter(file => 
      file.name.toLowerCase().includes(query)
    )
  }, [files, searchQuery])

  return (
    <div className={className}>
      {/* Current path display */}
      <div className="mb-4">
        <h3 className="text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
          Files in {repo.name}
          {currentPath && (
            <span className="text-gray-500 dark:text-gray-400">
              {' '}/ {currentPath}
            </span>
          )}
        </h3>

        {/* Search */}
        <input
          type="text"
          placeholder="Search files..."
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          className="w-full px-3 py-2 text-sm border border-gray-300 dark:border-gray-600 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 dark:bg-gray-800 dark:text-gray-200"
        />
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
              Back
            </div>
          </button>
        )}
        
        {loading ? (
          <div className="p-4 text-center text-gray-500">Loading files...</div>
        ) : error ? (
          <div className="p-4 text-center text-red-500">{error}</div>
        ) : filteredFiles.length === 0 ? (
          <div className="p-4 text-center text-gray-500">
            {searchQuery ? 'No files found matching your search' : 'No XML files found in this directory'}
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
    </div>
  )
}