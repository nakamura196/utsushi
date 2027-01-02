'use client'

// "editor1 · 3 分前" (older than a week: "editor1 · 2026/12/03"): who last changed a status, and when (docs/plans/status-by.md).
// Used by both book lists: OCR books (file-per-book, from the index) and genetic pages and books.
// Plain text, no link: it is often shown inside a card that is itself a link.

import { useLocale, useTranslations } from 'use-intl'
import { formatWhen, useNow } from '@/lib/relative-time'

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

/** `stacked`: the date under the name, for the column of a table.
 *  `kind`: what the date is of, for the tooltip — a status change (default) or a save of the page. */
export function StatusChangeLabel({ by, at, className = '', stacked = false, kind = 'status' }: StatusChangeInfo & { className?: string; stacked?: boolean; kind?: 'status' | 'save' }) {
  const t = useTranslations('Books')
  const locale = useLocale()
  const now = useNow()
  if (!at) return null
  const { short, full } = formatWhen(at, locale, now)
  const title =
    kind === 'save'
      ? by
        ? t('savedByAt', { by, at: full })
        : t('savedAt', { at: full })
      : by
        ? t('statusChangedByAt', { by, at: full })
        : t('statusChangedAt', { at: full })
  return (
    <span className={`inline-flex ${stacked ? 'flex-col items-start max-w-full' : 'items-center gap-1'} min-w-0 text-[11px] text-[var(--ds-fg-muted)] ${className}`} title={title} data-testid="status-change">
      {by && <span className="max-w-full truncate font-medium">{by}</span>}
      {by && !stacked && <span aria-hidden>·</span>}
      <time dateTime={at} className="whitespace-nowrap tabular-nums">
        {short}
      </time>
    </span>
  )
}
