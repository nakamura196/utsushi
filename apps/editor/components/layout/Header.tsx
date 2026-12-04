'use client'

import { useState, useEffect, useRef, type ReactNode } from 'react'
import { useSession } from '@/lib/session'
import { LoginButton } from '@/components/auth/LoginButton'
import { UserDropdown } from '@/components/auth/UserDropdown'
import { ThemeToggle } from '@/components/ui/ThemeToggle'
import { LayoutToggle, type Layout } from '@/components/ui/LayoutToggle'
import { LanguageSwitcher } from '@/components/ui/LanguageSwitcher'
import { Link } from '@/src/i18n/navigation'
import { ExternalLink, HelpCircle, Download, MoreHorizontal } from 'lucide-react'
import { useTranslations } from 'use-intl'


// lucide-react 1.x removed brand icons, so the GitHub mark is defined locally.
function Github({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M15 22v-4a4.8 4.8 0 0 0-1-3.5c3 0 6-2 6-5.5.08-1.25-.27-2.48-1-3.5.28-1.15.28-2.35 0-3.5 0 0-1 0-3 1.5-2.64-.5-5.36-.5-8 0C6 2 5 2 5 2c-.3 1.15-.3 2.35 0 3.5A5.403 5.403 0 0 0 4 9c0 3.5 3 5.5 6 5.5-.39.49-.68 1.05-.85 1.65S8.93 17.38 9 18v4" />
      <path d="M9 18c-4.51 2-5-2-7-2" />
    </svg>
  )
}

interface HeaderProps {
  currentFile?: {
    owner: string
    repo: string
    path: string
    branch?: string
  }
  onFileUpload: () => void
  onSave: () => void
  onGitHubSave?: () => void
  /** Always-available local XML download (shown when the primary save goes
   *  elsewhere, e.g. GitHub commit / local folder). */
  onDownload?: () => void
  hasDocument: boolean
  /** True while a save is in progress (disables the save button). */
  isSaving?: boolean
  /** Label for the save button (e.g. "Commit to GitHub" / "Save to folder"). */
  saveLabel?: string
  /** Tooltip of the save button (trial mode: says what pressing it will do). */
  saveTitle?: string
  /** Label for the local download button. */
  downloadLabel?: string
  /** Current layout and how to change it; the toggle is hidden when omitted. */
  layout?: Layout
  onLayoutChange?: (next: Layout) => void
  /** Shown first among the desktop actions, e.g. the book status selector. */
  extraActions?: ReactNode
}

export function Header({
  currentFile,
  onFileUpload,
  onSave,
  onGitHubSave,
  onDownload,
  hasDocument,
  isSaving = false,
  saveLabel,
  saveTitle,
  downloadLabel,
  layout,
  onLayoutChange,
  extraActions,
}: HeaderProps) {
  const { data: session } = useSession()
  const [showMobileMenu, setShowMobileMenu] = useState(false)
  const [showMoreMenu, setShowMoreMenu] = useState(false)
  const moreMenuRef = useRef<HTMLDivElement>(null)
  const t = useTranslations('Editor')
  const tc = useTranslations('Common')

  // Close the "More" dropdown on outside click or Escape.
  useEffect(() => {
    if (!showMoreMenu) return
    const onPointerDown = (e: MouseEvent) => {
      if (!moreMenuRef.current?.contains(e.target as Node)) setShowMoreMenu(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowMoreMenu(false)
    }
    document.addEventListener('mousedown', onPointerDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onPointerDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [showMoreMenu])

  // Secondary file actions (Save As… / Download XML) live behind a "More" menu
  // so the primary "Save" (overwrite) button stays unambiguous.
  const hasMoreActions = (!!session && !!onGitHubSave) || !!onDownload

  return (
    <header className="bg-[var(--ds-bg)] border-b border-[var(--ds-border)] shadow-sm">
      <div className="px-3 lg:px-4 py-3">
        <div className="flex items-center justify-between">
          {/* Logo and Title */}
          <div className="flex items-center space-x-2 lg:space-x-4 min-w-0 flex-1">
            <Link href="/" className="text-lg lg:text-xl font-bold text-[var(--ds-fg)] hover:text-[var(--ds-primary)] transition-colors whitespace-nowrap flex-shrink-0">
              Utsushi
            </Link>
            {currentFile && (
              <div className="text-sm text-[var(--ds-fg-muted)] hidden sm:flex items-center gap-2 min-w-0 overflow-hidden">
                <div className="flex items-center min-w-0">
                  <span className="font-medium flex-shrink-0">{currentFile.repo}</span>
                  {currentFile.branch && (
                    <span
                      className="ml-1.5 px-1.5 py-0.5 text-xs font-mono rounded-full border border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-700 dark:bg-amber-950/60 dark:text-amber-300 flex-shrink-0"
                      data-testid="header-branch-badge"
                    >
                      {currentFile.branch}
                    </span>
                  )}
                  <span className="mx-1 flex-shrink-0">/</span>
                  <span className="truncate">{currentFile.path}</span>
                </div>
                <a
                  href={`https://github.com/${currentFile.owner}/${currentFile.repo}/blob/${(currentFile.branch || 'main').split('/').map(encodeURIComponent).join('/')}/${currentFile.path}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[var(--ds-fg-muted)] hover:text-[var(--ds-fg)] dark:text-[var(--ds-fg-muted)] dark:hover:text-[var(--ds-fg)] transition-colors flex-shrink-0"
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
            className="lg:hidden p-2 text-[var(--ds-fg-muted)] hover:text-[var(--ds-fg)] cursor-pointer"
          >
            <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" />
            </svg>
          </button>

          {/* Desktop Actions */}
          <div className="hidden lg:flex items-center space-x-3 ml-3">
            {extraActions && <div className="flex items-center border-r pr-3">{extraActions}</div>}
            {/* File operations */}
            <div className="flex items-center space-x-2 border-r pr-3">
              <button
                onClick={onFileUpload}
                className="px-3 py-1.5 text-sm bg-[var(--ds-surface-2)] text-[var(--ds-fg)] rounded hover:bg-[var(--ds-surface-2)] cursor-pointer transition-colors flex items-center gap-1.5"
              >
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12" />
                </svg>
                {t('loadXML') || 'Load XML'}
              </button>
              
              {hasDocument && (
                <>
                  <button
                    onClick={onSave}
                    disabled={isSaving}
                    title={saveTitle}
                    className="px-3 py-1.5 text-sm bg-[var(--ds-primary)] text-white rounded hover:bg-[var(--ds-primary-hover)] transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-1.5 cursor-pointer"
                  >
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
                    </svg>
                    {isSaving ? (t('saving') || 'Saving...') : (saveLabel || t('downloadXML') || 'Download XML')}
                  </button>

                  {hasMoreActions && (
                    <div className="relative" ref={moreMenuRef}>
                      <button
                        onClick={() => setShowMoreMenu((v) => !v)}
                        aria-haspopup="menu"
                        aria-expanded={showMoreMenu}
                        className="px-3 py-1.5 text-sm bg-white dark:bg-[var(--ds-surface-2)] text-[var(--ds-fg)] border border-[var(--ds-border)] rounded hover:bg-[var(--ds-surface)] transition-colors flex items-center gap-1.5 cursor-pointer"
                      >
                        <MoreHorizontal className="w-4 h-4" />
                        {t('moreActions') || 'More'}
                      </button>
                      {showMoreMenu && (
                        <div
                          role="menu"
                          className="absolute right-0 mt-1 z-30 min-w-[200px] bg-[var(--ds-bg)] border border-[var(--ds-border)] rounded shadow-lg py-1"
                        >
                          {session && onGitHubSave && (
                            <button
                              role="menuitem"
                              onClick={() => { setShowMoreMenu(false); onGitHubSave() }}
                              className="w-full text-left px-3 py-2 text-sm text-[var(--ds-fg)] hover:bg-[var(--ds-surface)] flex items-center gap-2 cursor-pointer"
                            >
                              <Github className="w-4 h-4" />
                              {t('saveToGitHub') || 'Save As…'}
                            </button>
                          )}
                          {onDownload && (
                            <button
                              role="menuitem"
                              onClick={() => { setShowMoreMenu(false); onDownload() }}
                              className="w-full text-left px-3 py-2 text-sm text-[var(--ds-fg)] hover:bg-[var(--ds-surface)] flex items-center gap-2 cursor-pointer"
                            >
                              <Download className="w-4 h-4" />
                              {downloadLabel || t('downloadXML') || 'Download XML'}
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </>
              )}
            </div>

            {/* User section */}
            <div className="flex items-center gap-2">
              <Link
                href="/docs"
                title={tc('help')}
                className="p-1.5 text-[var(--ds-fg-muted)] hover:text-[var(--ds-fg)] dark:text-[var(--ds-fg-muted)] dark:hover:text-[var(--ds-fg)] rounded transition-colors"
              >
                <HelpCircle className="w-5 h-5" />
              </Link>
              <LanguageSwitcher />
              {layout && onLayoutChange && <LayoutToggle value={layout} onChange={onLayoutChange} />}
              <ThemeToggle />
              {session ? <UserDropdown /> : <LoginButton />}
            </div>
          </div>
        </div>

        {/* Mobile menu */}
        {showMobileMenu && (
          <div className="lg:hidden mt-3 pb-2 border-t border-[var(--ds-border)] pt-3">
            <div className="space-y-3">
              {/* Current file info */}
              {currentFile && (
                <div className="text-sm text-[var(--ds-fg-muted)] bg-[var(--ds-surface)] p-2 rounded">
                  <div className="flex items-center justify-between">
                    <div className="min-w-0 flex-1">
                      <div className="font-medium flex items-center gap-1.5 flex-wrap">
                        <span>{currentFile.repo}</span>
                        {currentFile.branch && (
                          <span className="px-1.5 py-0.5 text-xs font-mono rounded-full border border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-700 dark:bg-amber-950/60 dark:text-amber-300">
                            {currentFile.branch}
                          </span>
                        )}
                      </div>
                      <div className="text-xs truncate">{currentFile.path}</div>
                    </div>
                    <a
                      href={`https://github.com/${currentFile.owner}/${currentFile.repo}/blob/${(currentFile.branch || 'main').split('/').map(encodeURIComponent).join('/')}/${currentFile.path}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="ml-2 text-[var(--ds-fg-muted)] hover:text-[var(--ds-fg)] dark:text-[var(--ds-fg-muted)] dark:hover:text-[var(--ds-fg)] transition-colors"
                      title="View on GitHub"
                    >
                      <ExternalLink className="w-4 h-4" />
                    </a>
                  </div>
                </div>
              )}
              
              {/* File operations */}
              <div className="space-y-2">
                <button
                  onClick={onFileUpload}
                  className="w-full px-4 py-3 text-sm bg-[var(--ds-surface-2)] text-[var(--ds-fg)] rounded hover:bg-[var(--ds-surface-2)] cursor-pointer transition-colors flex items-center gap-2 touch-manipulation"
                >
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12" />
                  </svg>
                  {t('loadXMLFile') || 'Load XML File'}
                </button>
                
                {hasDocument && (
                  <>
                    <button
                      onClick={onSave}
                      disabled={isSaving}
                      title={saveTitle}
                      className="w-full px-4 py-3 text-sm bg-[var(--ds-primary)] text-white rounded hover:bg-[var(--ds-primary-hover)] transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2 touch-manipulation cursor-pointer"
                    >
                      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
                      </svg>
                      {isSaving ? (t('saving') || 'Saving...') : (saveLabel || t('downloadXML') || 'Download XML')}
                    </button>

                    {session && onGitHubSave && (
                      <button
                        onClick={onGitHubSave}
                        className="w-full px-4 py-3 text-sm bg-white dark:bg-[var(--ds-surface-2)] text-[var(--ds-fg)] border border-[var(--ds-border)] rounded hover:bg-[var(--ds-surface)] transition-colors flex items-center justify-center gap-2 touch-manipulation cursor-pointer"
                      >
                        <Github className="w-5 h-5" />
                        {t('saveToGitHub') || 'Save to GitHub'}
                      </button>
                    )}
                    {onDownload && (
                      <button
                        onClick={onDownload}
                        className="w-full px-4 py-3 text-sm bg-white dark:bg-[var(--ds-surface-2)] text-[var(--ds-fg)] border border-[var(--ds-border)] rounded hover:bg-[var(--ds-surface)] transition-colors flex items-center justify-center gap-2 touch-manipulation cursor-pointer"
                      >
                        <Download className="w-5 h-5" />
                        {downloadLabel || t('downloadXML') || 'Download XML'}
                      </button>
                    )}
                  </>
                )}

                <Link
                  href="/docs"
                  className="w-full px-4 py-3 text-sm bg-[var(--ds-surface-2)] text-[var(--ds-fg)] rounded hover:bg-[var(--ds-surface-2)] cursor-pointer transition-colors flex items-center gap-2 touch-manipulation"
                >
                  <HelpCircle className="w-5 h-5" />
                  {tc('help')}
                </Link>
              </div>

              {/* User controls */}
              <div className="flex items-center justify-between pt-2 border-t border-[var(--ds-border)]">
                <div className="flex items-center gap-2">
                  <LanguageSwitcher />
                  {layout && onLayoutChange && <LayoutToggle value={layout} onChange={onLayoutChange} />}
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