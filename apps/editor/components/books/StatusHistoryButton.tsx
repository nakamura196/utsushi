'use client'

// A small "History" button that opens the list of all status changes of a book or page
// (docs/plans/workflow-status.md (b)): the status, who set it and when, in local time, newest first.
// Both book screens use it: the OCR editor (history read from the opened file) and the genetic editor.

import { useEffect, useId, useRef, useState } from 'react'
import { History } from 'lucide-react'
import { useLocale, useTranslations } from 'use-intl'
import { useStatusLabels } from '@/lib/use-status-labels'
import type { StatusChange } from '@/lib/status-change'
import type { WorkflowStatus } from '@/lib/workflow-statuses'

export function StatusHistoryButton({
  changes: given,
  load,
  statuses,
  align = 'right',
  asLink = false,
}: {
  changes?: readonly StatusChange[]
  /** Reads the changes each time the list is opened, where they are not at hand. */
  load?: () => Promise<readonly StatusChange[]>
  statuses: readonly WorkflowStatus[]
  align?: 'left' | 'right'
  /** As a small link, for a table. */
  asLink?: boolean
}) {
  const [read, setRead] = useState<readonly StatusChange[] | 'failed' | null>(null)
  const changes = given ?? (read === 'failed' || !read ? [] : read)
  const t = useTranslations('Books')
  const locale = useLocale()
  const labels = useStatusLabels(statuses)
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLSpanElement>(null)
  const id = useId()

  useEffect(() => {
    if (!open) return
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent) {
        if (e.key === 'Escape') setOpen(false)
      } else if (box.current && !box.current.contains(e.target as Node)) {
        setOpen(false)
      }
    }
    document.addEventListener('mousedown', close)
    document.addEventListener('keydown', close)
    return () => {
      document.removeEventListener('mousedown', close)
      document.removeEventListener('keydown', close)
    }
  }, [open])

  const format = (when: string) => {
    const d = new Date(when)
    return Number.isNaN(d.getTime()) ? when : new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' }).format(d)
  }

  return (
    <span ref={box} className={`relative flex-shrink-0 ${asLink ? 'leading-4' : 'inline-block'}`}>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => {
          setOpen(!open)
          if (open || !load) return
          setRead(null)
          load().then(setRead, () => setRead('failed'))
        }}
        className={
          asLink
            ? 'text-[11px] text-[var(--ds-primary)] hover:underline cursor-pointer whitespace-nowrap'
            : 'inline-flex items-center gap-1 px-1.5 py-0.5 text-xs rounded border border-[var(--ds-border)] hover:bg-[var(--ds-surface)] cursor-pointer whitespace-nowrap'
        }
        data-testid="status-history-button"
      >
        {!asLink && <History aria-hidden className="w-3.5 h-3.5" />}
        {t('statusHistory')}
      </button>
      {open && (
        <div
          id={id}
          role="dialog"
          aria-label={t('statusHistoryTitle')}
          className={`absolute ${align === 'left' ? 'left-0' : 'right-0'} top-full mt-1 z-50 w-72 max-h-80 overflow-auto rounded border border-[var(--ds-border)] bg-[var(--ds-surface)] text-[var(--ds-fg)] shadow-lg p-2 text-xs`}
          data-testid="status-history"
        >
          <p className="font-medium mb-1">{t('statusHistoryTitle')}</p>
          {load && read === null ? (
            <p role="status" className="text-[var(--ds-fg-muted)]">{t('statusHistoryLoading')}</p>
          ) : read === 'failed' ? (
            <p role="alert" className="text-red-600">{t('statusHistoryFailed')}</p>
          ) : changes.length === 0 ? (
            <p className="text-[var(--ds-fg-muted)]">{t('statusHistoryEmpty')}</p>
          ) : (
            <ol className="space-y-1">
              {changes.map((c, i) => (
                <li key={`${c.when}-${i}`} className="flex flex-col" data-testid="status-history-item">
                  <span className="font-medium">{labels.label(c.status)}</span>
                  <span className="text-[var(--ds-fg-muted)]">
                    {c.by ?? c.who ?? t('statusHistoryUnknownPerson')} · <time dateTime={c.when}>{format(c.when)}</time>
                  </span>
                </li>
              ))}
            </ol>
          )}
        </div>
      )}
    </span>
  )
}
