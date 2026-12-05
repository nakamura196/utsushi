'use client'

import { useState, useEffect, useRef, type ReactNode } from 'react'
import { useSession } from '@/lib/session'
import { LoginButton } from '@/components/auth/LoginButton'
import { UserDropdown } from '@/components/auth/UserDropdown'
import { useTheme } from '@/components/providers/ThemeProvider'
import { LayoutToggle, type Layout } from '@/components/ui/LayoutToggle'
import { languages, useSwitchLanguage } from '@/components/ui/LanguageSwitcher'
import { Link } from '@/src/i18n/navigation'
import { ExternalLink, HelpCircle, Download, MoreHorizontal, Upload, Moon, Check, Languages } from 'lucide-react'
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
  /** Shown in the bar before the save button (inside "More" on narrow screens), e.g. the book status selector. */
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
  const [showMoreMenu, setShowMoreMenu] = useState(false)
  const moreMenuRef = useRef<HTMLDivElement>(null)
  const t = useTranslations('Editor')
  const tc = useTranslations('Common')
  const { resolvedTheme, setTheme } = useTheme()
  const { currentLocale, switchTo } = useSwitchLanguage()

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


  const closeMenu = () => setShowMoreMenu(false)
  const blobUrl = currentFile
    ? `https://github.com/${currentFile.owner}/${currentFile.repo}/blob/${(currentFile.branch || 'main').split('/').map(encodeURIComponent).join('/')}/${currentFile.path}`
    : null
  const branchBadge = (testId?: string) =>
    currentFile?.branch && (
      <span
        className="ml-1.5 px-1.5 py-0.5 text-xs font-mono rounded-full border border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-700 dark:bg-amber-950/60 dark:text-amber-300 flex-shrink-0"
        data-testid={testId}
      >
        {currentFile.branch}
      </span>
    )
  const itemClass = 'w-full text-left px-3 py-2 text-sm text-[var(--ds-fg)] hover:bg-[var(--ds-surface)] flex items-center gap-2 cursor-pointer'
  const separator = <div role="separator" className="my-1 border-t border-[var(--ds-border)]" />

  // Only what is used while correcting stays in the bar: the file, the book controls (extraActions), save,
  // and the account. Everything else (load / save as / download, layout, theme, language, help) is under "More".
  return (
    <header className="bg-[var(--ds-bg)] border-b border-[var(--ds-border)] shadow-sm">
      <div className="px-3 lg:px-4 py-2.5 flex items-center gap-3">
        {/* Logo and file */}
        {/* The logo sits outside the shrinking part, so a crowded bar shortens the file name instead of drawing over the logo. */}
        <Link href="/" className="text-lg lg:text-xl font-bold text-[var(--ds-fg)] hover:text-[var(--ds-primary)] transition-colors whitespace-nowrap flex-shrink-0">
          Utsushi
        </Link>
        <div className="flex items-center gap-2 lg:gap-4 min-w-0 flex-1">
          {currentFile && blobUrl && (
            <div className="text-sm text-[var(--ds-fg-muted)] hidden sm:flex items-center gap-2 min-w-0 overflow-hidden">
              <div className="flex items-center min-w-0" title={`${currentFile.repo}${currentFile.branch ? ` (${currentFile.branch})` : ''} / ${currentFile.path}`}>
                <span className="font-medium flex-shrink-0 hidden xl:inline">{currentFile.repo}</span>
                {branchBadge('header-branch-badge')}
                <span className="mx-1 flex-shrink-0">/</span>
                <span className="truncate">{currentFile.path}</span>
              </div>
              <a
                href={blobUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="text-[var(--ds-fg-muted)] hover:text-[var(--ds-fg)] transition-colors flex-shrink-0"
                title="View on GitHub"
              >
                <ExternalLink className="w-4 h-4" />
              </a>
            </div>
          )}
        </div>

        {extraActions && <div className="hidden md:flex items-center flex-shrink-0">{extraActions}</div>}

        {hasDocument ? (
          <button
            onClick={onSave}
            disabled={isSaving}
            title={saveTitle}
            className="px-3 py-1.5 text-sm bg-[var(--ds-primary)] text-white rounded hover:bg-[var(--ds-primary-hover)] transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-1.5 cursor-pointer whitespace-nowrap flex-shrink-0"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
            </svg>
            {isSaving ? (t('saving') || 'Saving...') : (saveLabel || t('downloadXML') || 'Download XML')}
          </button>
        ) : (
          <button
            onClick={onFileUpload}
            className="px-3 py-1.5 text-sm bg-[var(--ds-surface-2)] text-[var(--ds-fg)] rounded cursor-pointer transition-colors flex items-center gap-1.5 whitespace-nowrap flex-shrink-0"
          >
            <Upload className="w-4 h-4" aria-hidden="true" />
            {t('loadXML') || 'Load XML'}
          </button>
        )}

        {/* More: secondary file actions and settings */}
        <div className="relative flex-shrink-0" ref={moreMenuRef}>
          <button
            onClick={() => setShowMoreMenu((v) => !v)}
            aria-haspopup="menu"
            aria-expanded={showMoreMenu}
            aria-label={t('moreActions') || 'More'}
            title={t('moreActions') || 'More'}
            className="px-2.5 py-1.5 text-sm bg-white dark:bg-[var(--ds-surface-2)] text-[var(--ds-fg)] border border-[var(--ds-border)] rounded hover:bg-[var(--ds-surface)] transition-colors flex items-center gap-1.5 cursor-pointer"
          >
            <MoreHorizontal className="w-4 h-4" aria-hidden="true" />
            <span className="hidden lg:inline">{t('moreActions') || 'More'}</span>
          </button>
          {showMoreMenu && (
            <div
              role="menu"
              className="absolute right-0 mt-1 z-30 w-64 max-w-[calc(100vw-1.5rem)] bg-[var(--ds-bg)] border border-[var(--ds-border)] rounded shadow-lg py-1"
            >
              {/* On narrow screens the file and the book controls are not in the bar; show them here. */}
              {(currentFile || extraActions) && (
                <div className="md:hidden px-3 py-2 space-y-2 border-b border-[var(--ds-border)] mb-1">
                  {currentFile && blobUrl && (
                    <div className="text-xs text-[var(--ds-fg-muted)] min-w-0">
                      <div className="font-medium flex items-center flex-wrap">
                        <span>{currentFile.repo}</span>
                        {branchBadge()}
                      </div>
                      <a href={blobUrl} target="_blank" rel="noopener noreferrer" className="break-all hover:underline">
                        {currentFile.path}
                      </a>
                    </div>
                  )}
                  {extraActions}
                </div>
              )}
              {hasDocument && (
                <button role="menuitem" onClick={() => { closeMenu(); onFileUpload() }} className={itemClass}>
                  <Upload className="w-4 h-4" aria-hidden="true" />
                  {t('loadXML') || 'Load XML'}
                </button>
              )}
              {hasDocument && session && onGitHubSave && (
                <button role="menuitem" onClick={() => { closeMenu(); onGitHubSave() }} className={itemClass}>
                  <Github className="w-4 h-4" />
                  {t('saveToGitHub') || 'Save As…'}
                </button>
              )}
              {hasDocument && onDownload && (
                <button role="menuitem" onClick={() => { closeMenu(); onDownload() }} className={itemClass}>
                  <Download className="w-4 h-4" aria-hidden="true" />
                  {downloadLabel || t('downloadXML') || 'Download XML'}
                </button>
              )}
              {hasDocument && separator}

              {layout && onLayoutChange && (
                <div className="px-3 py-1.5 flex items-center justify-between gap-2 text-sm text-[var(--ds-fg)]">
                  <span>{t('layout')}</span>
                  <LayoutToggle value={layout} onChange={onLayoutChange} />
                </div>
              )}
              <button
                role="menuitemcheckbox"
                aria-checked={resolvedTheme === 'dark'}
                onClick={() => setTheme(resolvedTheme === 'dark' ? 'light' : 'dark')}
                className={itemClass}
              >
                <Moon className="w-4 h-4" aria-hidden="true" />
                <span className="flex-1">{t('darkMode')}</span>
                {resolvedTheme === 'dark' && <Check className="w-4 h-4" aria-hidden="true" />}
              </button>
              <div className="px-3 pt-1.5 pb-0.5 text-xs text-[var(--ds-fg-muted)] flex items-center gap-2">
                <Languages className="w-4 h-4" aria-hidden="true" />
                {t('language')}
              </div>
              {languages.map((lang) => (
                <button
                  key={lang.code}
                  role="menuitemradio"
                  aria-checked={currentLocale === lang.code}
                  onClick={() => { closeMenu(); if (currentLocale !== lang.code) switchTo(lang.code) }}
                  className={`${itemClass} pl-9`}
                >
                  <span className="flex-1">{lang.name}</span>
                  {currentLocale === lang.code && <Check className="w-4 h-4" aria-hidden="true" />}
                </button>
              ))}
              {separator}
              <Link href="/docs" role="menuitem" onClick={closeMenu} className={itemClass}>
                <HelpCircle className="w-4 h-4" aria-hidden="true" />
                {tc('help')}
              </Link>
            </div>
          )}
        </div>

        <div className="flex-shrink-0">{session ? <UserDropdown /> : <LoginButton />}</div>
      </div>
    </header>
  )
}
