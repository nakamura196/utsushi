'use client'

import { useState } from 'react'
import { useSession } from 'next-auth/react'
import { LoginButton } from '@/components/auth/LoginButton'
import { GitHubFileBrowser } from '@/components/github/GitHubFileBrowser'
import { ThemeToggle } from '@/components/ui/ThemeToggle'
import { LanguageSwitcher } from '@/components/ui/LanguageSwitcher'
import { Link } from '@/src/i18n/navigation'

interface HeaderProps {
  currentFile?: {
    owner: string
    repo: string
    path: string
  }
  onFileUpload: (e: React.ChangeEvent<HTMLInputElement>) => void
  onGitHubFileSelect: (owner: string, repo: string, path: string, content: string) => void
  onSave: () => void
  onGitHubSave?: () => void
  hasDocument: boolean
  isSavingToGitHub?: boolean
}

export function Header({ 
  currentFile, 
  onFileUpload, 
  onGitHubFileSelect, 
  onSave, 
  onGitHubSave,
  hasDocument,
  isSavingToGitHub = false
}: HeaderProps) {
  const { data: session } = useSession()
  const [showGitHubBrowser, setShowGitHubBrowser] = useState(false)

  return (
    <header className="bg-white dark:bg-gray-800 border-b border-gray-200 dark:border-gray-700 shadow-sm">
      <div className="px-4 py-3">
        <div className="flex items-center justify-between">
          {/* Logo and Title */}
          <div className="flex items-center space-x-4">
            <Link href="/" className="text-xl font-bold text-gray-900 dark:text-white hover:text-blue-600 dark:hover:text-blue-400 transition-colors">
              TEI/IIIF Editor
            </Link>
            {currentFile && (
              <div className="text-sm text-gray-600 dark:text-gray-400">
                <span className="font-medium">{currentFile.repo}</span>
                <span className="mx-1">/</span>
                <span>{currentFile.path}</span>
              </div>
            )}
          </div>

          {/* Actions */}
          <div className="flex items-center space-x-3">
            {/* File operations */}
            <div className="flex items-center space-x-2 border-r pr-3">
              <input
                type="file"
                accept=".xml"
                onChange={onFileUpload}
                className="hidden"
                id="file-upload"
              />
              <label
                htmlFor="file-upload"
                className="px-3 py-1.5 text-sm bg-gray-100 dark:bg-gray-700 text-gray-700 dark:text-gray-300 rounded hover:bg-gray-200 dark:hover:bg-gray-600 cursor-pointer transition-colors flex items-center gap-1.5"
              >
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12" />
                </svg>
                Load XML
              </label>
              
              {session && (
                <button
                  onClick={() => setShowGitHubBrowser(!showGitHubBrowser)}
                  className="px-3 py-1.5 text-sm bg-gray-900 text-white rounded hover:bg-gray-800 transition-colors"
                >
                  {showGitHubBrowser ? 'Close GitHub' : 'Open from GitHub'}
                </button>
              )}
              
              {hasDocument && (
                <>
                  <button
                    onClick={onSave}
                    className="px-3 py-1.5 text-sm bg-green-600 text-white rounded hover:bg-green-700 transition-colors flex items-center gap-1.5"
                  >
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
                    </svg>
                    Download XML
                  </button>
                  
                  {currentFile && session && onGitHubSave && (
                    <button
                      onClick={onGitHubSave}
                      disabled={isSavingToGitHub}
                      className="px-3 py-1.5 text-sm bg-purple-600 text-white rounded hover:bg-purple-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-1.5"
                    >
                      {isSavingToGitHub ? (
                        <>
                          <svg className="animate-spin h-4 w-4 text-white" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                            <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                            <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                          </svg>
                          Saving...
                        </>
                      ) : (
                        'Save to GitHub'
                      )}
                    </button>
                  )}
                </>
              )}
            </div>

            {/* User section */}
            <LanguageSwitcher />
            <ThemeToggle />
            <LoginButton />
          </div>
        </div>

        {/* GitHub Browser Dropdown */}
        {showGitHubBrowser && (
          <div className="mt-3 pb-2">
            <div className="bg-gray-50 dark:bg-gray-900 rounded-lg p-3 shadow-inner">
              <GitHubFileBrowser onFileSelect={onGitHubFileSelect} />
            </div>
          </div>
        )}
      </div>
    </header>
  )
}