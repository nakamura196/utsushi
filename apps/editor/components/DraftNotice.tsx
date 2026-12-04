'use client'

// Shown when a draft kept across sign-in could not be restored because the file changed on GitHub meanwhile
// (lib/save-draft.ts). The draft stays in sessionStorage; this offers it as a download.

import { useTranslations } from 'use-intl'
import { AlertTriangle } from 'lucide-react'

export function DraftNotice({ onDownload, onDismiss }: { onDownload: () => void; onDismiss: () => void }) {
  const t = useTranslations('Trial')
  return (
    <div
      role="alert"
      data-testid="draft-stale-notice"
      className="border-b px-3 py-1.5 text-sm border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-700 dark:bg-amber-950/60 dark:text-amber-200 flex flex-wrap items-center gap-x-3 gap-y-1"
    >
      <span className="inline-flex items-center gap-1.5">
        <AlertTriangle aria-hidden className="w-4 h-4 shrink-0" />
        {t('draftStale')}
      </span>
      <button type="button" className="underline cursor-pointer" onClick={onDownload}>
        {t('downloadDraft')}
      </button>
      <button type="button" className="underline cursor-pointer" onClick={onDismiss}>
        {t('dismiss')}
      </button>
    </div>
  )
}
