'use client'

import { useState } from 'react'
import { useParams, usePathname, useSearchParams } from '@/src/navigation'
import { useRouter } from '@/src/navigation'
import { useTranslations } from 'use-intl'

export const languages = [
  { code: 'en', name: 'English', flag: '🇺🇸' },
  { code: 'ja', name: '日本語', flag: '🇯🇵' }
]

/** The current locale and a function that reopens the same page (path and query) in another locale. */
export function useSwitchLanguage() {
  const params = useParams()
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const router = useRouter()
  const currentLocale = params.locale as string

  const switchTo = (langCode: string) => {
    // Get the current path without locale
    const pathWithoutLocale = pathname.replace(`/${currentLocale}`, '') || '/'
    // Preserve query parameters
    const queryString = searchParams.toString()
    router.push(`/${langCode}${pathWithoutLocale === '/' ? '' : pathWithoutLocale}${queryString ? `?${queryString}` : ''}`)
  }
  return { currentLocale, switchTo }
}

export function LanguageSwitcher() {
  const [isOpen, setIsOpen] = useState(false)
  const { currentLocale, switchTo } = useSwitchLanguage()
  const t = useTranslations('LanguageSwitcher')

  const currentLanguage = languages.find(lang => lang.code === currentLocale) || languages[0]

  const handleLanguageChange = (langCode: string) => {
    setIsOpen(false)
    switchTo(langCode)
  }

  return (
    <div className="relative">
      <button
        onClick={() => setIsOpen(!isOpen)}
        className="flex items-center gap-1.5 p-2 rounded-lg hover:bg-[var(--ds-surface-2)] transition-colors cursor-pointer"
        aria-label={t('switchLanguage')}
        title={currentLanguage.name}
      >
        <span className="text-lg">{currentLanguage.flag}</span>
        <svg
          className={`w-3.5 h-3.5 text-[var(--ds-fg-muted)] transition-transform ${isOpen ? 'rotate-180' : ''}`}
          fill="none"
          stroke="currentColor"
          viewBox="0 0 24 24"
        >
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
        </svg>
      </button>

      {isOpen && (
        <div className="absolute right-0 mt-2 w-32 bg-[var(--ds-bg)] rounded-md shadow-lg border border-[var(--ds-border)] z-50">
          <div className="py-1">
            {languages.map((language) => (
              <button
                key={language.code}
                onClick={() => handleLanguageChange(language.code)}
                className={`w-full text-left px-3 py-2 text-sm flex items-center space-x-2 hover:bg-[var(--ds-surface-2)] transition-colors cursor-pointer ${
                  currentLocale === language.code 
                    ? 'bg-[var(--ds-surface)] text-[var(--ds-primary)] dark:text-[var(--ds-primary)]' 
                    : 'text-[var(--ds-fg)]'
                }`}
              >
                <span className="text-base">{language.flag}</span>
                <span>{language.name}</span>
                {currentLocale === language.code && (
                  <svg className="w-4 h-4 ml-auto" fill="currentColor" viewBox="0 0 20 20">
                    <path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd" />
                  </svg>
                )}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* クリック領域外でメニューを閉じるためのオーバーレイ */}
      {isOpen && (
        <div
          className="fixed inset-0 z-40 cursor-default"
          onClick={() => setIsOpen(false)}
        />
      )}
    </div>
  )
}