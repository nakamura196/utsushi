// `/:locale/*`: checks the locale, provides its messages, sets <html lang>.
// Replaces app/[locale]/layout.tsx (NextIntlClientProvider) and the next-intl middleware.

import { useEffect } from 'react'
import { Navigate, Outlet, useLocation, useParams } from 'react-router'
import { IntlProvider, type AbstractIntlMessages } from 'use-intl'
import en from '@/messages/en.json'
import ja from '@/messages/ja.json'
import { detectLocale, isLocale, type Locale } from './i18n/routing'
import { GitHubNotices } from '@/components/GitHubNotices'
import { MissingFileNotice } from '@/components/StaleVersion'

const MESSAGES: Record<Locale, AbstractIntlMessages> = { en, ja }

export function LocaleLayout() {
  const { locale } = useParams()
  const location = useLocation()

  useEffect(() => {
    if (isLocale(locale)) document.documentElement.lang = locale
  }, [locale])

  if (!isLocale(locale)) {
    // `/editor?x` (no locale, e.g. an old link) → `/{detected}/editor?x`
    return <Navigate to={`/${detectLocale()}${location.pathname}${location.search}${location.hash}`} replace />
  }

  return (
    <IntlProvider locale={locale} messages={MESSAGES[locale]} timeZone="Asia/Tokyo">
      <GitHubNotices />
      <MissingFileNotice />
      <Outlet />
    </IntlProvider>
  )
}
