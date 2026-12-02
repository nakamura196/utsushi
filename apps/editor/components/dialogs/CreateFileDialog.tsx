'use client'

import { useState, useRef } from 'react'
import { useTranslations } from 'use-intl'
import { GitHubDirectoryBrowser } from '@/components/github/GitHubDirectoryBrowser'
import { parseTEIXML } from '@/lib/tei-parser'
import { fetchGitHubAPI } from '@/lib/github-fetch'
import { type BranchTarget, branchFor } from '@/lib/branch-target'

interface CreateFileDialogProps {
  isOpen: boolean
  onClose: () => void
  onFileCreated: (owner: string, repo: string, path: string, branch?: string) => void
  /** Branch currently open; used only when the chosen repo is the same one. */
  branchTarget?: BranchTarget
}

export function CreateFileDialog({ isOpen, onClose, onFileCreated, branchTarget }: CreateFileDialogProps) {
  const t = useTranslations('CreateFile')
  const [step, setStep] = useState<'input' | 'select-location'>('input')
  const [fileContent, setFileContent] = useState('')
  const [fileName, setFileName] = useState('')
  const [selectedLocation, setSelectedLocation] = useState<{
    owner: string
    repo: string
    path: string
  } | null>(null)
  const [isCreating, setIsCreating] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)

  if (!isOpen) return null

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return

    try {
      const text = await file.text()
      // Validate TEI/XML
      await parseTEIXML(text)
      setFileContent(text)
      setFileName(file.name)
      setError(null)
    } catch {
      setError(t('invalidTeiFile'))
    }
  }

  const handleTextPaste = async (text: string) => {
    try {
      // Validate TEI/XML
      await parseTEIXML(text)
      setFileContent(text)
      if (!fileName) {
        setFileName('new-tei-document.xml')
      }
      setError(null)
    } catch {
      setError(t('invalidTeiContent'))
    }
  }

  const handleNext = () => {
    if (!fileContent) {
      setError(t('noContentError'))
      return
    }
    setStep('select-location')
  }

  const handleSelectLocation = (owner: string, repo: string, path: string) => {
    setSelectedLocation({ owner, repo, path })
  }

  const handleCreate = async () => {
    if (!selectedLocation || !fileContent || !fileName) return

    setIsCreating(true)
    setError(null)

    try {
      const fullPath = selectedLocation.path 
        ? `${selectedLocation.path}/${fileName}`
        : fileName
      // Stay on the open branch when creating into the same repository.
      const branch = branchFor(branchTarget, selectedLocation.owner, selectedLocation.repo)

      const response = await fetchGitHubAPI('/api/github/files', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          owner: selectedLocation.owner,
          repo: selectedLocation.repo,
          path: fullPath,
          content: fileContent,
          message: `Create ${fileName}`,
          ...(branch ? { branch } : {}),
        }),
      })

      if (response.status === 401) return
      if (!response.ok) {
        const data = await response.json()
        throw new Error(data.error || 'Failed to create file')
      }

      onFileCreated(selectedLocation.owner, selectedLocation.repo, fullPath, branch)
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create file')
    } finally {
      setIsCreating(false)
    }
  }

  const handleReset = () => {
    setStep('input')
    setFileContent('')
    setFileName('')
    setSelectedLocation(null)
    setError(null)
    if (fileInputRef.current) {
      fileInputRef.current.value = ''
    }
  }

  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
      <div className="bg-[var(--ds-bg)] rounded-lg shadow-xl w-full max-w-4xl max-h-[90vh] flex flex-col">
        {/* Header */}
        <div className="px-6 py-4 border-b dark:border-[var(--ds-border)]">
          <div className="flex items-center justify-between">
            <h2 className="text-xl font-semibold text-[var(--ds-fg)]">
              {t('title')}
            </h2>
            <button
              onClick={onClose}
              className="text-[var(--ds-fg-muted)] hover:text-[var(--ds-fg)] dark:hover:text-[var(--ds-fg)]"
            >
              <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          </div>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-6">
          {step === 'input' ? (
            <div className="space-y-6">
              {/* File name input */}
              <div>
                <label className="block text-sm font-medium text-[var(--ds-fg)] mb-2">
                  {t('fileName')}
                </label>
                <input
                  type="text"
                  value={fileName}
                  onChange={(e) => setFileName(e.target.value)}
                  placeholder="document.xml"
                  className="w-full px-3 py-2 border border-[var(--ds-border)] rounded-md shadow-sm focus:ring-[var(--ds-ring)] focus:border-[var(--ds-primary)] dark:bg-[var(--ds-surface-2)] dark:text-white"
                />
              </div>

              {/* Upload or paste content */}
              <div>
                <label className="block text-sm font-medium text-[var(--ds-fg)] mb-2">
                  {t('content')}
                </label>
                
                <div className="space-y-4">
                  {/* File upload */}
                  <div className="border-2 border-dashed border-[var(--ds-border)] rounded-lg p-6 text-center">
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept=".xml,.tei"
                      onChange={handleFileUpload}
                      className="hidden"
                      id="file-upload"
                    />
                    <label
                      htmlFor="file-upload"
                      className="cursor-pointer text-[var(--ds-primary)] hover:text-[var(--ds-primary)] dark:text-[var(--ds-primary)] dark:hover:text-[var(--ds-primary)]"
                    >
                      <svg className="w-12 h-12 mx-auto mb-4 text-[var(--ds-fg-muted)]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12" />
                      </svg>
                      <span className="text-sm">{t('uploadFile')}</span>
                    </label>
                  </div>

                  {/* Or divider */}
                  <div className="relative">
                    <div className="absolute inset-0 flex items-center">
                      <div className="w-full border-t border-[var(--ds-border)]"></div>
                    </div>
                    <div className="relative flex justify-center text-sm">
                      <span className="px-2 bg-[var(--ds-bg)] text-[var(--ds-fg-muted)]">{t('or')}</span>
                    </div>
                  </div>

                  {/* Text area */}
                  <div>
                    <textarea
                      value={fileContent}
                      onChange={(e) => handleTextPaste(e.target.value)}
                      placeholder={t('pasteContent')}
                      className="w-full h-64 px-3 py-2 border border-[var(--ds-border)] rounded-md shadow-sm focus:ring-[var(--ds-ring)] focus:border-[var(--ds-primary)] dark:bg-[var(--ds-surface-2)] dark:text-white font-mono text-sm"
                    />
                  </div>
                </div>
              </div>

              {/* Error message */}
              {error && (
                <div className="bg-red-50 dark:bg-red-900/30 border border-red-200 dark:border-red-800 rounded-md p-3">
                  <p className="text-sm text-red-600 dark:text-red-400">{error}</p>
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-4">
              <div>
                <h3 className="text-lg font-medium text-[var(--ds-fg)] mb-2">
                  {t('selectLocation')}
                </h3>
                <p className="text-sm text-[var(--ds-fg-muted)] mb-4">
                  {t('selectLocationDescription')}
                </p>
                
                {selectedLocation && (
                  <div className="bg-[var(--ds-surface)] dark:bg-[var(--ds-surface-2)]/30 border border-[var(--ds-border)] dark:border-[var(--ds-border)] rounded-md p-3 mb-4">
                    <p className="text-sm text-[var(--ds-primary)] dark:text-[var(--ds-primary)]">
                      {t('selectedLocation')}: {selectedLocation.owner}/{selectedLocation.repo}
                      {selectedLocation.path && `/${selectedLocation.path}`}
                    </p>
                  </div>
                )}

                <div className="border border-[var(--ds-border)] rounded-lg overflow-hidden" style={{ height: '400px' }}>
                  <GitHubDirectoryBrowser
                    onDirectorySelect={handleSelectLocation}
                    branchTarget={branchTarget}
                  />
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t dark:border-[var(--ds-border)] bg-[var(--ds-surface)]">
          <div className="flex justify-between">
            <button
              onClick={step === 'input' ? onClose : handleReset}
              className="px-4 py-2 text-[var(--ds-fg)] hover:text-[var(--ds-fg)] dark:hover:text-[var(--ds-fg)]"
            >
              {step === 'input' ? t('cancel') : t('back')}
            </button>
            
            <div className="space-x-3">
              {step === 'input' ? (
                <button
                  onClick={handleNext}
                  disabled={!fileContent || !fileName}
                  className="px-4 py-2 bg-[var(--ds-primary)] text-white rounded-md hover:bg-[var(--ds-primary-hover)] disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {t('next')}
                </button>
              ) : (
                <button
                  onClick={handleCreate}
                  disabled={!selectedLocation || isCreating}
                  className="px-4 py-2 bg-[var(--ds-primary)] text-white rounded-md hover:bg-[var(--ds-primary-hover)] disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {isCreating ? t('creating') : t('create')}
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}