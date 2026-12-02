'use client'

import { useState } from 'react'
import { GitHubRepoList, GitHubRepo } from './GitHubRepoList'
import { GitHubFile } from './GitHubFileList'
import { useTranslations } from 'use-intl'
import { fetchGitHubAPI } from '@/lib/github-fetch'
import { type BranchTarget, branchFor } from '@/lib/branch-target'

interface TreeItem {
  path: string
  type: string
  sha: string
}

interface ContentItem {
  name: string
  path: string
  type: string
  sha: string
  size?: number
}

interface GitHubDirectoryBrowserProps {
  onDirectorySelect: (owner: string, repo: string, path: string) => void
  /** Branch currently open; used only when the chosen repo is the same one. */
  branchTarget?: BranchTarget
}

export function GitHubDirectoryBrowser({ onDirectorySelect, branchTarget }: GitHubDirectoryBrowserProps) {
  const t = useTranslations('GitHubBrowser')
  const [selectedRepo, setSelectedRepo] = useState<GitHubRepo | null>(null)
  const [currentPath, setCurrentPath] = useState('')
  const [files, setFiles] = useState<GitHubFile[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [pathHistory, setPathHistory] = useState<string[]>([])

  const fetchFiles = async (path: string = '') => {
    if (!selectedRepo) return

    setLoading(true)
    setError(null)

    try {
      const url = new URL('/api/github/files', window.location.origin)
      url.searchParams.append('owner', selectedRepo.owner)
      url.searchParams.append('repo', selectedRepo.name)
      if (path) {
        url.searchParams.append('path', path)
      }
      const branch = branchFor(branchTarget, selectedRepo.owner, selectedRepo.name)
      if (branch) url.searchParams.append('ref', branch)

      const response = await fetchGitHubAPI(url.toString())
      if (!response.ok) {
        throw new Error(`Failed to fetch files: ${response.statusText}`)
      }

      const data = await response.json()
      if (data.tree) {
        // GitHub Tree API response
        const formattedFiles = data.tree
          .filter((item: TreeItem) => item.type === 'tree') // Only show directories
          .map((item: TreeItem) => ({
            name: item.path.split('/').pop() || item.path,
            path: item.path,
            type: 'dir' as const,
            sha: item.sha
          }))
          .sort((a: GitHubFile, b: GitHubFile) => a.name.localeCompare(b.name))
        
        setFiles(formattedFiles)
      } else if (Array.isArray(data)) {
        // Standard Contents API response
        const directories = data
          .filter(item => item.type === 'dir')
          .map((item: ContentItem) => ({
            name: item.name,
            path: item.path,
            type: item.type as 'dir',
            size: item.size,
            sha: item.sha
          }))
          .sort((a: GitHubFile, b: GitHubFile) => a.name.localeCompare(b.name))
        
        setFiles(directories)
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to fetch files')
    } finally {
      setLoading(false)
    }
  }

  const handleRepoSelect = (repo: GitHubRepo) => {
    setSelectedRepo(repo)
    setCurrentPath('')
    setPathHistory([])
    fetchFiles()
  }

  const handleDirectoryClick = (dir: GitHubFile) => {
    setPathHistory([...pathHistory, currentPath])
    setCurrentPath(dir.path)
    fetchFiles(dir.path)
  }

  const handleBack = () => {
    if (pathHistory.length > 0) {
      const previousPath = pathHistory[pathHistory.length - 1]
      setCurrentPath(previousPath)
      setPathHistory(pathHistory.slice(0, -1))
      fetchFiles(previousPath)
    }
  }

  const handleSelectCurrentDirectory = () => {
    if (selectedRepo) {
      onDirectorySelect(selectedRepo.owner, selectedRepo.name, currentPath)
    }
  }

  return (
    <div className="flex flex-col h-full">
      {!selectedRepo ? (
        <GitHubRepoList onRepoSelect={handleRepoSelect} />
      ) : (
        <div className="flex-1 flex flex-col">
          {/* Breadcrumb */}
          <div className="px-4 py-2 bg-[var(--ds-surface)] border-b dark:border-[var(--ds-border)]">
            <div className="flex items-center justify-between">
              <div className="flex items-center space-x-2 text-sm">
                <button
                  onClick={() => setSelectedRepo(null)}
                  className="text-[var(--ds-primary)] hover:text-[var(--ds-primary)] dark:text-[var(--ds-primary)] dark:hover:text-[var(--ds-primary)] cursor-pointer"
                >
                  {t('repositories')}
                </button>
                <span className="text-[var(--ds-fg-muted)]">/</span>
                <span className="font-medium">{selectedRepo.name}</span>
                {currentPath && (
                  <>
                    <span className="text-[var(--ds-fg-muted)]">/</span>
                    <span className="text-[var(--ds-fg)]">{currentPath}</span>
                  </>
                )}
              </div>
              <button
                onClick={handleSelectCurrentDirectory}
                className="px-3 py-1 bg-[var(--ds-primary)] text-white text-sm rounded hover:bg-[var(--ds-primary-hover)] cursor-pointer"
              >
                {t('selectDirectory')}
              </button>
            </div>
          </div>

          {/* File list */}
          <div className="flex-1 overflow-y-auto">
            {loading ? (
              <div className="p-8 text-center">
                <div className="inline-block animate-spin rounded-full h-8 w-8 border-b-2 border-[var(--ds-border)] dark:border-white"></div>
                <p className="mt-2 text-[var(--ds-fg-muted)]">{t('loading')}</p>
              </div>
            ) : error ? (
              <div className="p-4 text-red-600 dark:text-red-400">{error}</div>
            ) : (
              <>
                {currentPath && (
                  <button
                    onClick={handleBack}
                    className="w-full px-4 py-2 text-left hover:bg-[var(--ds-surface-2)] flex items-center space-x-2 cursor-pointer"
                  >
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 19l-7-7m0 0l7-7m-7 7h18" />
                    </svg>
                    <span>..</span>
                  </button>
                )}
                {files.length === 0 ? (
                  <div className="p-4 text-center text-[var(--ds-fg-muted)]">
                    {t('noDirectories')}
                  </div>
                ) : (
                  files.map((file) => (
                    <button
                      key={file.path}
                      onClick={() => handleDirectoryClick(file)}
                      className="w-full px-4 py-2 text-left hover:bg-[var(--ds-surface-2)] flex items-center justify-between group cursor-pointer"
                    >
                      <div className="flex items-center">
                        <svg className="w-4 h-4 mr-2 text-[var(--ds-fg-muted)]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 7v10a2 2 0 002 2h14a2 2 0 002-2V9a2 2 0 00-2-2h-6l-2-2H5a2 2 0 00-2 2z" />
                        </svg>
                        <span className="text-sm font-medium text-[var(--ds-fg)]">{file.name}</span>
                      </div>
                      <svg className="w-4 h-4 text-[var(--ds-fg-muted)] group-hover:text-[var(--ds-fg)] dark:group-hover:text-[var(--ds-fg)]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                      </svg>
                    </button>
                  ))
                )}
              </>
            )}
          </div>
        </div>
      )}
    </div>
  )
}