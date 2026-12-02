'use client'

import { useState, useEffect } from 'react'
import { useTranslations } from 'use-intl'
import { fetchGitHubAPI } from '@/lib/github-fetch'
import { loadAllRepos } from '@/lib/github-repos'
import { type BranchTarget, branchFor } from '@/lib/branch-target'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Loader2, FolderOpen, ChevronLeft, FileText, Folder } from 'lucide-react'

interface Repository {
  id: number
  name: string
  full_name: string
  private: boolean
  updated_at: string
}

interface FileItem {
  name: string
  path: string
  type: 'file' | 'dir'
  sha?: string
}

interface SaveToGitHubDialogProps {
  open: boolean
  onClose: () => void
  onSave: (owner: string, repo: string, path: string, message: string) => Promise<void>
  fileName?: string
  /** Branch currently open; used only when the chosen repo is the same one. */
  branchTarget?: BranchTarget
}

export function SaveToGitHubDialog({ open, onClose, onSave, fileName = 'document.xml', branchTarget }: SaveToGitHubDialogProps) {
  const t = useTranslations('SaveToGitHub')
  const [repositories, setRepositories] = useState<Repository[]>([])
  const [selectedRepo, setSelectedRepo] = useState<Repository | null>(null)
  const [currentPath, setCurrentPath] = useState('')
  const [files, setFiles] = useState<FileItem[]>([])
  const [isLoading, setIsLoading] = useState(false)
  const [isSaving, setIsSaving] = useState(false)
  const [fileNameInput, setFileNameInput] = useState(fileName)
  const [commitMessage, setCommitMessage] = useState('')
  const [error, setError] = useState<string | null>(null)

  // Load repositories when dialog opens
  useEffect(() => {
    if (open) {
      loadRepositories()
      setFileNameInput(fileName)
      setCommitMessage(t('defaultCommitMessage', { fileName }))
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, fileName, t])

  const loadRepositories = async () => {
    setIsLoading(true)
    setError(null)
    try {
      const { repos: reposList, unauthorized } = await loadAllRepos<{
        id: number
        name: string
        fullName: string
        private: boolean
        updatedAt: string
      }>()
      if (unauthorized) return
      // Map the data to match our interface
      const mappedRepos = reposList.map(repo => ({
        id: repo.id,
        name: repo.name,
        full_name: repo.fullName,
        private: repo.private,
        updated_at: repo.updatedAt
      }))
      setRepositories(mappedRepos)
    } catch (error) {
      console.error('Error loading repositories:', error)
      setError(t('errorLoadingRepos'))
    } finally {
      setIsLoading(false)
    }
  }

  const loadFiles = async (repo: Repository, path: string = '') => {
    setIsLoading(true)
    setError(null)
    try {
      const owner = repo.full_name.split('/')[0]
      const repoName = repo.name
      const q = new URLSearchParams({ owner, repo: repoName })
      if (path) q.set('path', path)
      const branch = branchFor(branchTarget, owner, repoName)
      if (branch) q.set('ref', branch)

      const response = await fetchGitHubAPI(`/api/github/files?${q.toString()}`)
      if (response.status === 401) return
      if (!response.ok) throw new Error('Failed to load files')
      const data = await response.json()
      
      if (data.type === 'dir' && Array.isArray(data.content)) {
        const sortedFiles = data.content.sort((a: FileItem, b: FileItem) => {
          if (a.type === b.type) return a.name.localeCompare(b.name)
          return a.type === 'dir' ? -1 : 1
        })
        setFiles(sortedFiles)
      }
    } catch (error) {
      console.error('Error loading files:', error)
      setError(t('errorLoadingFiles'))
    } finally {
      setIsLoading(false)
    }
  }

  const handleSelectRepository = (repo: Repository) => {
    setSelectedRepo(repo)
    setCurrentPath('')
    loadFiles(repo)
  }

  const handleNavigateToPath = (path: string) => {
    if (!selectedRepo) return
    setCurrentPath(path)
    loadFiles(selectedRepo, path)
  }

  const handleBack = () => {
    if (currentPath) {
      // Navigate to parent directory
      const parentPath = currentPath.split('/').slice(0, -1).join('/')
      handleNavigateToPath(parentPath)
    } else if (selectedRepo) {
      // Go back to repository list
      setSelectedRepo(null)
      setFiles([])
      setCurrentPath('')
    } else {
      onClose()
    }
  }

  const handleSave = async () => {
    if (!selectedRepo || !fileNameInput.trim()) return
    
    setIsSaving(true)
    setError(null)
    
    try {
      const owner = selectedRepo.full_name.split('/')[0]
      const fullPath = currentPath ? `${currentPath}/${fileNameInput}` : fileNameInput
      
      await onSave(owner, selectedRepo.name, fullPath, commitMessage)
      onClose()
    } catch (error) {
      console.error('Error saving file:', error)
      // Append GitHub's actual reason (permission, write conflict, …) so the
      // user can act on it instead of seeing only a generic failure.
      const detail = error instanceof Error ? error.message : ''
      setError(detail ? `${t('errorSaving')}: ${detail}` : t('errorSaving'))
    } finally {
      setIsSaving(false)
    }
  }

  const renderContent = () => {
    if (!selectedRepo) {
      // Repository selection
      return (
        <div className="space-y-2 max-h-[400px] overflow-y-auto">
          {repositories.map((repo) => (
            <button
              key={repo.id}
              onClick={() => handleSelectRepository(repo)}
              className="w-full text-left p-3 rounded-lg border border-[var(--ds-border)] hover:bg-[var(--ds-surface)] dark:hover:bg-[var(--ds-surface-2)] transition-colors"
            >
              <div className="flex items-center justify-between">
                <div>
                  <div className="font-medium">{repo.name}</div>
                  <div className="text-sm text-[var(--ds-fg-muted)]">
                    {repo.private ? '🔒 Private' : '🌐 Public'}
                  </div>
                </div>
                <ChevronLeft className="w-5 h-5 rotate-180 text-[var(--ds-fg-muted)]" />
              </div>
            </button>
          ))}
        </div>
      )
    }

    // File browser
    return (
      <div className="space-y-4">
        <div className="text-sm text-[var(--ds-fg-muted)]">
          {t('selectedLocation')}: {selectedRepo.name}/{currentPath || ''}
        </div>
        
        <div className="space-y-2 max-h-[300px] overflow-y-auto border rounded-lg p-2">
          {files.map((file) => (
            <button
              key={file.path}
              onClick={() => file.type === 'dir' && handleNavigateToPath(file.path)}
              disabled={file.type !== 'dir'}
              className={`w-full text-left p-2 rounded flex items-center gap-2 ${
                file.type === 'dir'
                  ? 'hover:bg-[var(--ds-surface-2)] dark:hover:bg-[var(--ds-surface-2)] cursor-pointer'
                  : 'opacity-50 cursor-default'
              }`}
            >
              {file.type === 'dir' ? (
                <Folder className="w-4 h-4 text-[var(--ds-primary)]" />
              ) : (
                <FileText className="w-4 h-4 text-[var(--ds-fg-muted)]" />
              )}
              <span className="text-sm">{file.name}</span>
            </button>
          ))}
          {files.length === 0 && !isLoading && (
            <div className="text-center py-4 text-[var(--ds-fg-muted)]">
              {t('emptyDirectory')}
            </div>
          )}
        </div>

        <div className="space-y-3">
          <div>
            <label className="text-sm font-medium mb-1 block">{t('fileName')}</label>
            <Input
              value={fileNameInput}
              onChange={(e) => setFileNameInput(e.target.value)}
              placeholder="document.xml"
              className="w-full"
            />
          </div>
          
          <div>
            <label className="text-sm font-medium mb-1 block">{t('commitMessage')}</label>
            <Input
              value={commitMessage}
              onChange={(e) => setCommitMessage(e.target.value)}
              placeholder={t('commitMessagePlaceholder')}
              className="w-full"
            />
          </div>
        </div>

        {error && (
          <div className="text-sm text-red-600 dark:text-red-400">
            {error}
          </div>
        )}
      </div>
    )
  }

  return (
    <Dialog open={open} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-[600px]">
        <DialogHeader>
          <DialogTitle>{t('title')}</DialogTitle>
        </DialogHeader>
        
        {isLoading ? (
          <div className="flex items-center justify-center py-8">
            <Loader2 className="w-8 h-8 animate-spin" />
          </div>
        ) : (
          <>
            {renderContent()}
            
            <div className="flex justify-between mt-6">
              <Button
                variant="outline"
                onClick={handleBack}
                disabled={isSaving}
              >
                {selectedRepo ? t('back') : t('cancel')}
              </Button>
              
              {selectedRepo && (
                <Button
                  onClick={handleSave}
                  disabled={isSaving || !fileNameInput.trim() || !commitMessage.trim()}
                >
                  {isSaving ? (
                    <>
                      <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                      {t('saving')}
                    </>
                  ) : (
                    <>
                      <FolderOpen className="w-4 h-4 mr-2" />
                      {t('save')}
                    </>
                  )}
                </Button>
              )}
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  )
}