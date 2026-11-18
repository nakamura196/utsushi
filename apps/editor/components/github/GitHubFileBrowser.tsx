'use client'

import { useState } from 'react'
import { GitHubRepoList, GitHubRepo } from './GitHubRepoList'
import { GitHubFileList, GitHubFile } from './GitHubFileList'
import { fetchGitHubAPI } from '@/lib/github-fetch'
import { base64ToUtf8 } from '@/lib/base64'

interface GitHubFileBrowserProps {
  onFileSelect: (owner: string, repo: string, path: string, content: string) => void
}

export function GitHubFileBrowser({ onFileSelect }: GitHubFileBrowserProps) {
  const [selectedRepo, setSelectedRepo] = useState<GitHubRepo | null>(null)

  const handleFileSelect = async (file: GitHubFile) => {
    if (!selectedRepo || file.type !== 'file') return
    
    try {
      const response = await fetchGitHubAPI(
        `/api/github/files?owner=${selectedRepo.owner}&repo=${selectedRepo.name}&path=${file.path}`
      )
      const data = await response.json()
      
      if (data.type === 'file' && data.content) {
        const content = base64ToUtf8(data.content.content)
        onFileSelect(selectedRepo.owner, selectedRepo.name, file.path, content)
      }
    } catch (error) {
      console.error('Failed to fetch file content:', error)
    }
  }

  return (
    <div className="space-y-4">
      {!selectedRepo ? (
        <GitHubRepoList
          onRepoSelect={setSelectedRepo}
          className="max-h-64"
        />
      ) : (
        <>
          <button
            onClick={() => setSelectedRepo(null)}
            className="text-sm text-[var(--ds-primary)] hover:text-[var(--ds-primary)] dark:text-[var(--ds-primary)] dark:hover:text-[var(--ds-primary)] flex items-center gap-1"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 19l-7-7m0 0l7-7m-7 7h18" />
            </svg>
            Back to repositories
          </button>
          
          <GitHubFileList
            repo={selectedRepo}
            onFileSelect={handleFileSelect}
            className="max-h-64"
          />
        </>
      )}
    </div>
  )
}