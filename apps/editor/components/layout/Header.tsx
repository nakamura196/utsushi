'use client'

import { useState } from 'react'
import { useSession } from 'next-auth/react'
import { LoginButton } from '@/components/auth/LoginButton'
import { UserDropdown } from '@/components/auth/UserDropdown'
import { ThemeToggle } from '@/components/ui/ThemeToggle'
import { LanguageSwitcher } from '@/components/ui/LanguageSwitcher'
import { Link } from '@/src/i18n/navigation'
import { ExternalLink } from 'lucide-react'
import { useTranslations } from 'next-intl'

interface HeaderProps {
  currentFile?: {
    owner: string
    repo: string
    path: string
  }
  onFileUpload: (e: React.ChangeEvent<HTMLInputElement>) => void
  onSave: () => void
  onGitHubSave?: () => void
  hasDocument: boolean
  isSavingToGitHub?: boolean
}

export function Header({ 
  currentFile, 
  onFileUpload, 
  onSave, 
  onGitHubSave,
  hasDocument,
  isSavingToGitHub = false
}: HeaderProps) {
  const { data: session } = useSession()
  const [showMobileMenu, setShowMobileMenu] = useState(false)
  const t = useTranslations('Editor')

  return (
    <header className="bg-white dark:bg-gray-800 border-b border-gray-200 dark:border-gray-700 shadow-sm">
      <div className="px-3 lg:px-4 py-3">
        <div className="flex items-center justify-between">
          {/* Logo and Title */}
          <div className="flex items-center space-x-2 lg:space-x-4 min-w-0 flex-1">
            <Link href="/" className="text-lg lg:text-xl font-bold text-gray-900 dark:text-white hover:text-blue-600 dark:hover:text-blue-400 transition-colors whitespace-nowrap flex-shrink-0">
              TEI/OCR Editor
            </Link>
            {currentFile && (
              <div className="text-sm text-gray-600 dark:text-gray-400 hidden sm:flex items-center gap-2 min-w-0 overflow-hidden">
                <div className="flex items-center min-w-0">
                  <span className="font-medium flex-shrink-0">{currentFile.repo}</span>
                  <span className="mx-1 flex-shrink-0">/</span>
                  <span className="truncate">{currentFile.path}</span>
                </div>
                <a
                  href={`https://github.com/${currentFile.owner}/${currentFile.repo}/blob/main/${currentFile.path}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200 transition-colors flex-shrink-0"
                  title="View on GitHub"
                >
                  <ExternalLink className="w-4 h-4" />
                </a>
              </div>
            )}
          </div>

          {/* Mobile menu toggle */}
          <button
            onClick={() => setShowMobileMenu(!showMobileMenu)}
            className="lg:hidden p-2 text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white"
          >
            <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" />
            </svg>
          </button>

          {/* Desktop Actions */}
          <div className="hidden lg:flex items-center space-x-3">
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
                {t('loadXML') || 'Load XML'}
              </label>
              
              {hasDocument && (
                <>
                  <button
                    onClick={onSave}
                    className="px-3 py-1.5 text-sm bg-green-600 text-white rounded hover:bg-green-700 transition-colors flex items-center gap-1.5"
                  >
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
                    </svg>
                    {t('downloadXML') || 'Download XML'}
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
                          {t('saving') || 'Saving...'}
                        </>
                      ) : (
                        t('saveToGitHub') || 'Save to GitHub'
                      )}
                    </button>
                  )}
                </>
              )}
            </div>

            {/* User section */}
            <div className="flex items-center gap-2">
              <LanguageSwitcher />
              <ThemeToggle />
              {session ? <UserDropdown /> : <LoginButton />}
            </div>
          </div>
        </div>

        {/* Mobile menu */}
        {showMobileMenu && (
          <div className="lg:hidden mt-3 pb-2 border-t border-gray-200 dark:border-gray-700 pt-3">
            <div className="space-y-3">
              {/* Current file info */}
              {currentFile && (
                <div className="text-sm text-gray-600 dark:text-gray-400 bg-gray-50 dark:bg-gray-700 p-2 rounded">
                  <div className="flex items-center justify-between">
                    <div className="min-w-0 flex-1">
                      <div className="font-medium">{currentFile.repo}</div>
                      <div className="text-xs truncate">{currentFile.path}</div>
                    </div>
                    <a
                      href={`https://github.com/${currentFile.owner}/${currentFile.repo}/blob/main/${currentFile.path}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="ml-2 text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200 transition-colors"
                      title="View on GitHub"
                    >
                      <ExternalLink className="w-4 h-4" />
                    </a>
                  </div>
                </div>
              )}
              
              {/* File operations */}
              <div className="space-y-2">
                <input
                  type="file"
                  accept=".xml"
                  onChange={onFileUpload}
                  className="hidden"
                  id="mobile-file-upload"
                />
                <label
                  htmlFor="mobile-file-upload"
                  className="w-full px-4 py-3 text-sm bg-gray-100 dark:bg-gray-700 text-gray-700 dark:text-gray-300 rounded hover:bg-gray-200 dark:hover:bg-gray-600 cursor-pointer transition-colors flex items-center gap-2 touch-manipulation"
                >
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12" />
                  </svg>
                  {t('loadXMLFile') || 'Load XML File'}
                </label>
                
                {hasDocument && (
                  <>
                    <button
                      onClick={onSave}
                      className="w-full px-4 py-3 text-sm bg-green-600 text-white rounded hover:bg-green-700 transition-colors flex items-center justify-center gap-2 touch-manipulation"
                    >
                      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
                      </svg>
                      {t('downloadXML') || 'Download XML'}
                    </button>
                    
                    {currentFile && session && onGitHubSave && (
                      <button
                        onClick={onGitHubSave}
                        disabled={isSavingToGitHub}
                        className="w-full px-4 py-3 text-sm bg-purple-600 text-white rounded hover:bg-purple-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2 touch-manipulation"
                      >
                        {isSavingToGitHub ? (
                          <>
                            <svg className="animate-spin h-5 w-5 text-white" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                              <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                              <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                            </svg>
                            {t('savingToGitHub') || 'Saving to GitHub...'}
                          </>
                        ) : (
                          t('saveToGitHub') || 'Save to GitHub'
                        )}
                      </button>
                    )}
                  </>
                )}
              </div>

              {/* User controls */}
              <div className="flex items-center justify-between pt-2 border-t border-gray-200 dark:border-gray-700">
                <div className="flex items-center gap-2">
                  <LanguageSwitcher />
                  <ThemeToggle />
                </div>
                {session ? <UserDropdown /> : <LoginButton />}
              </div>
            </div>
          </div>
        )}

      </div>
    </header>
  )
}