import { useState } from 'react'
import { useTranslations } from 'use-intl'
import { useStatusLabels } from '@/lib/use-status-labels'
import type { WorkflowStatus } from '@/lib/workflow-statuses'

/** A status for all the chosen books. Nothing is chosen at first, so that a press changes none by mistake. */
export function BulkStatus({
  statuses,
  count,
  busy,
  onApply,
}: {
  statuses: readonly WorkflowStatus[]
  count: number
  busy: boolean
  onApply: (status: string | null) => Promise<void>
}) {
  const t = useTranslations('Books')
  const labels = useStatusLabels(statuses)
  const [value, setValue] = useState('')
  return (
    <div className="flex flex-wrap items-center gap-1.5 text-sm" data-testid="file-books-bulk-status">
      <select
        aria-label={t('bulkStatusLabel')}
        value={value}
        disabled={busy}
        onChange={(e) => setValue(e.target.value)}
        className="border border-[var(--ds-border)] rounded px-1.5 py-0.5 bg-[var(--ds-surface)] text-[var(--ds-fg)] disabled:opacity-50"
      >
        <option value="">{t('bulkStatusChoose')}</option>
        {statuses.map((s) => (
          <option key={s.id} value={`s:${s.id}`}>
            {labels.label(s.id)}
          </option>
        ))}
        <option value="unset">{t('statusUnset')}</option>
      </select>
      <button
        type="button"
        disabled={busy || !value || count === 0}
        onClick={() => void onApply(value === 'unset' ? null : value.slice(2))}
        className="px-2 py-0.5 rounded border border-[var(--ds-border)] hover:bg-[var(--ds-surface-2)] cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
      >
        {t('bulkStatusApply', { count })}
      </button>
    </div>
  )
}
