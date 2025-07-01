'use client'

import { useState } from 'react'
import { useSession } from 'next-auth/react'
import { LoginButton } from '@/components/auth/LoginButton'
import { GitHubFileBrowser } from '@/components/github/GitHubFileBrowser'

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
}

export function Header({ 
  currentFile, 
  onFileUpload, 
  onGitHubFileSelect, 
  onSave, 
  onGitHubSave,
  hasDocument 
}: HeaderProps) {
  const { data: session } = useSession()
  const [showGitHubBrowser, setShowGitHubBrowser] = useState(false)

  return (
    <header className="bg-white border-b shadow-sm">
      <div className="px-4 py-3">
        <div className="flex items-center justify-between">
          {/* Logo and Title */}
          <div className="flex items-center space-x-4">
            <h1 className="text-xl font-bold text-gray-900">TEI/IIIF Editor</h1>
            {currentFile && (
              <div className="text-sm text-gray-600">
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
                className="px-3 py-1.5 text-sm bg-gray-100 text-gray-700 rounded hover:bg-gray-200 cursor-pointer transition-colors flex items-center gap-1.5"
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
                      className="px-3 py-1.5 text-sm bg-purple-600 text-white rounded hover:bg-purple-700 transition-colors"
                    >
                      Save to GitHub
                    </button>
                  )}
                </>
              )}
            </div>

            {/* User section */}
            <LoginButton />
          </div>
        </div>

        {/* GitHub Browser Dropdown */}
        {showGitHubBrowser && (
          <div className="mt-3 pb-2">
            <div className="bg-gray-50 rounded-lg p-3 shadow-inner">
              <GitHubFileBrowser onFileSelect={onGitHubFileSelect} />
            </div>
          </div>
        )}
      </div>
    </header>
  )
}