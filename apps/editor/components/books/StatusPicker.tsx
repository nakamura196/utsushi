import { useState } from 'react'
import { useTranslations } from 'use-intl'
import { ChevronDown } from 'lucide-react'
import { StatusBadge } from './StatusBadge'
import { useStatusLabels } from '@/lib/use-status-labels'
import { middleRankOf, statusIndexOf, statusStageOf, type WorkflowStatus } from '@/lib/workflow-statuses'

/** The badge of a book's status in the list, with the choice of another over it. The change is saved at once. */
export function StatusPicker({
  name,
  status,
  statuses,
  onPick,
}: {
  name: string
  status: string | null
  statuses: readonly WorkflowStatus[]
  /** Settles when it is saved or has failed; the caller says which. */
  onPick: (status: string | null) => Promise<void>
}) {
  const t = useTranslations('Books')
  const labels = useStatusLabels(statuses)
  const [saving, setSaving] = useState(false)
  return (
    <span className={`relative inline-flex items-center gap-0.5 rounded-full hover:bg-[var(--ds-surface-2)] focus-within:ring-2 focus-within:ring-[var(--ds-ring)] ${saving ? 'opacity-50' : ''}`}>
      <StatusBadge status={status} stage={statusStageOf(statuses, status)} middleRank={middleRankOf(statuses, status)} label={labels.label(status)} />
      <ChevronDown aria-hidden className="w-3 h-3 text-[var(--ds-fg-muted)]" />
      {/* Laid over the badge, so the list of the browser opens from it. */}
      <select
        aria-label={t('changeStatusOf', { name })}
        value={status ?? 'unset'}
        disabled={saving}
        onChange={async (e) => {
          setSaving(true)
          await onPick(e.target.value === 'unset' ? null : e.target.value)
          setSaving(false)
        }}
        className="absolute inset-0 w-full opacity-0 cursor-pointer disabled:cursor-wait text-sm"
        data-testid="file-books-status-select"
      >
        <option value="unset">{t('statusUnset')}</option>
        {status !== null && statusIndexOf(statuses, status) < 0 && (
          <option value={status} disabled>
            {labels.label(status)}
          </option>
        )}
        {statuses.map((s) => (
          <option key={s.id} value={s.id}>
            {labels.label(s.id)}
          </option>
        ))}
      </select>
    </span>
  )
}
