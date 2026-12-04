'use client'

// "editor1 · 2026/12/03 14:12": who last changed a status, and when (docs/plans/status-by.md).
// Used by both book lists: OCR books (file-per-book, from the index) and genetic pages and books.
// Plain text, no link: it is often shown inside a card that is itself a link.

import { useLocale, useTranslations } from 'use-intl'

export interface StatusChangeInfo {
  by?: string
  at?: string
}

/** The latest of several changes (a book's pages); null when none has a date. */
export function latestStatusChange(changes: Iterable<StatusChangeInfo | null | undefined>): StatusChangeInfo | null {
  let best: StatusChangeInfo | null = null
  for (const c of changes) {
    if (!c?.at) continue
    if (!best || Date.parse(c.at) > Date.parse(best.at!)) best = c
  }
  return best
}

export function StatusChangeLabel({ by, at, className = '' }: StatusChangeInfo & { className?: string }) {
  const t = useTranslations('Books')
  const locale = useLocale()
  if (!at) return null
  const date = new Date(at)
  const valid = !Number.isNaN(date.getTime())
  const short = valid ? new Intl.DateTimeFormat(locale, { dateStyle: 'short', timeStyle: 'short' }).format(date) : at
  const full = valid ? new Intl.DateTimeFormat(locale, { dateStyle: 'long', timeStyle: 'long' }).format(date) : at
  const title = by ? t('statusChangedByAt', { by, at: full }) : t('statusChangedAt', { at: full })
  return (
    <span className={`inline-flex items-center gap-1 min-w-0 text-[11px] text-[var(--ds-fg-muted)] ${className}`} title={title} data-testid="status-change">
      {by && <span className="truncate font-medium">{by}</span>}
      {by && <span aria-hidden>·</span>}
      <time dateTime={at} className="whitespace-nowrap tabular-nums">
        {short}
      </time>
    </span>
  )
}
