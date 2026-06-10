'use client'

import { useState } from 'react'
import { LoginButton } from '@/components/auth/LoginButton'
import { UserDropdown } from '@/components/auth/UserDropdown'
import { useSession } from 'next-auth/react'
import { ThemeToggle } from '@/components/ui/ThemeToggle'
import { LanguageSwitcher } from '@/components/ui/LanguageSwitcher'
import { Link } from '@/src/i18n/navigation'
import { useTranslations } from 'next-intl'

export function SimpleHeader() {
  const t = useTranslations('Common')
  const { data: session } = useSession()
  const [showMobileMenu, setShowMobileMenu] = useState(false)
  
  return (
    <header className="bg-[var(--ds-bg)] border-b border-[var(--ds-border)] shadow-sm">
      <div className="px-4 py-3">
        <div className="flex items-center justify-between">
          {/* Logo and Title */}
          <div className="flex items-center space-x-6">
            <Link href="/" className="text-xl font-bold text-[var(--ds-fg)] hover:text-[var(--ds-primary)] transition-colors">
              TEI/OCR Editor
            </Link>
            <nav className="hidden sm:flex items-center space-x-4">
              <Link href="/documentation" className="text-[var(--ds-fg-muted)] hover:text-[var(--ds-primary)] transition-colors">
                {t('documentation') || 'Documentation'}
              </Link>
              <Link href="/help" className="text-[var(--ds-fg-muted)] hover:text-[var(--ds-primary)] transition-colors">
                {t('help') || 'Help'}
              </Link>
              <Link href="/news" className="text-[var(--ds-fg-muted)] hover:text-[var(--ds-primary)] transition-colors">
                {t('news') || 'News'}
              </Link>
            </nav>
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
          <div className="hidden lg:flex items-center gap-2">
            <LanguageSwitcher />
            <ThemeToggle />
            {session ? <UserDropdown /> : <LoginButton />}
          </div>
        </div>

        {/* Mobile menu */}
        {showMobileMenu && (
          <div className="lg:hidden mt-3 pb-2 border-t border-[var(--ds-border)] pt-3">
            <nav className="mb-4">
              <Link 
                href="/documentation" 
                className="block px-2 py-2 text-[var(--ds-fg-muted)] hover:text-[var(--ds-primary)] transition-colors"
                onClick={() => setShowMobileMenu(false)}
              >
                {t('documentation') || 'Documentation'}
              </Link>
              <Link
                href="/help"
                className="block px-2 py-2 text-[var(--ds-fg-muted)] hover:text-[var(--ds-primary)] transition-colors"
                onClick={() => setShowMobileMenu(false)}
              >
                {t('help') || 'Help'}
              </Link>
              <Link
                href="/news"
                className="block px-2 py-2 text-[var(--ds-fg-muted)] hover:text-[var(--ds-primary)] transition-colors"
                onClick={() => setShowMobileMenu(false)}
              >
                {t('news') || 'News'}
              </Link>
            </nav>
            <div className="flex items-center justify-between px-2">
              <div className="flex items-center gap-2">
                <LanguageSwitcher />
                <ThemeToggle />
              </div>
              {session ? <UserDropdown /> : <LoginButton />}
            </div>
          </div>
        )}
      </div>
    </header>
  )
}