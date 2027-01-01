// What is shown when a file of the app could not be loaded, mostly after a release (lib/stale-version.ts).

import { useEffect, useState } from 'react'
import { useRouteError } from 'react-router'
import { useTranslations } from 'use-intl'
import { X } from 'lucide-react'
import { dismissMissingFileNotice, isMissingFileError, recoverFromMissingFile, useMissingFileNotice } from '@/lib/stale-version'

function ReloadButton() {
  const t = useTranslations('StaleVersion')
  return (
    <button
      type="button"
      onClick={() => window.location.reload()}
      className="shrink-0 rounded bg-[var(--ds-primary)] px-4 py-2 text-sm text-white"
    >
      {t('reload')}
    </button>
  )
}

/** In place of a page whose file is missing. Any other error goes on to the router as before. */
export function MissingPage() {
  const error = useRouteError()
  const t = useTranslations('StaleVersion')
  const missing = isMissingFileError(error)
  const [stuck, setStuck] = useState(false)
  useEffect(() => {
    if (!missing || recoverFromMissingFile()) return
    // This page says it all.
    dismissMissingFileNotice()
    setStuck(true)
  }, [missing])

  if (!missing) throw error
  if (!stuck) return <div className="flex h-screen items-center justify-center">Loading...</div>
  return (
    <div role="alert" className="flex min-h-screen flex-col items-center justify-center gap-4 p-4 text-center">
      <h1 className="text-xl font-bold">{t('pageTitle')}</h1>
      <p>{t('pageBody')}</p>
      <ReloadButton />
    </div>
  )
}

/** Over the page in use, when a part of it is missing and the page was not reloaded. */
export function MissingFileNotice() {
  const t = useTranslations('StaleVersion')
  if (!useMissingFileNotice()) return null
  return (
    <div
      role="alert"
      data-testid="missing-file-notice"
      className="fixed inset-x-0 bottom-4 z-50 mx-auto flex w-[calc(100%-2rem)] max-w-2xl items-center gap-3 rounded border border-[var(--ds-border)] bg-[var(--ds-bg)] p-4 text-sm text-[var(--ds-fg)] shadow-lg"
    >
      <p className="grow">{t('notice')}</p>
      <ReloadButton />
      <button type="button" onClick={dismissMissingFileNotice} aria-label={t('close')} className="shrink-0 p-1">
        <X className="h-4 w-4" />
      </button>
    </div>
  )
}
