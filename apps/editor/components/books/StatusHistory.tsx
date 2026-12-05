'use client'

// "History" next to a status selector: every recorded status change, newest first
// (docs/plans/workflow-status.md, (b)). Shared by the OCR editor (one book file) and the genetic editor (one page).

import { useState } from 'react'
import { History } from 'lucide-react'
import { useLocale, useTranslations } from 'use-intl'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { useStatusLabels } from '@/lib/use-status-labels'
import { DEFAULT_STATUSES, type WorkflowStatus } from '@/lib/workflow-statuses'
import type { StatusChange } from '@/lib/status-change'

export function StatusHistoryButton({
  changes,
  statuses = DEFAULT_STATUSES,
}: {
  /** The recorded changes, newest first. */
  changes: readonly StatusChange[]
  statuses?: readonly WorkflowStatus[]
}) {
  const t = useTranslations('Books')
  const locale = useLocale()
  const labels = useStatusLabels(statuses)
  const [open, setOpen] = useState(false)
  const when = (iso: string) => {
    const d = new Date(iso)
    return Number.isNaN(d.getTime()) ? iso : new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' }).format(d)
  }
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        title={t('statusHistoryTitle')}
        aria-label={t('statusHistoryTitle')}
        className="inline-flex items-center gap-1 px-1.5 py-0.5 text-xs rounded border border-[var(--ds-border)] text-[var(--ds-fg-muted)] hover:bg-[var(--ds-surface)] cursor-pointer"
        data-testid="status-history-button"
      >
        <History aria-hidden className="w-3.5 h-3.5" />
        {changes.length}
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="text-[var(--ds-fg)]" data-testid="status-history-dialog">
          <DialogHeader>
            <DialogTitle>{t('statusHistoryTitle')}</DialogTitle>
            <DialogDescription className="text-[var(--ds-fg-muted)]">{t('statusHistoryNote')}</DialogDescription>
          </DialogHeader>
          {changes.length === 0 ? (
            <p className="text-sm text-[var(--ds-fg-muted)]">{t('statusHistoryEmpty')}</p>
          ) : (
            <ol className="max-h-80 overflow-y-auto divide-y divide-[var(--ds-border)] text-sm" data-testid="status-history-list">
              {changes.map((c, i) => (
                <li key={`${c.when}-${i}`} className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 py-1.5">
                  <span className="font-medium">{labels.label(c.status)}</span>
                  <span className="text-[var(--ds-fg-muted)]">{c.by ?? c.who ?? '—'}</span>
                  <time dateTime={c.when} className="ml-auto text-xs tabular-nums text-[var(--ds-fg-muted)]">
                    {when(c.when)}
                  </time>
                </li>
              ))}
            </ol>
          )}
        </DialogContent>
      </Dialog>
    </>
  )
}
