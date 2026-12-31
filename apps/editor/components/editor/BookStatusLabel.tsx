import { useTranslations } from 'use-intl'
import { UserRound } from 'lucide-react'
import { StatusBadge } from '@/components/books/StatusBadge'
import { useStatusLabels } from '@/lib/use-status-labels'
import { DEFAULT_STATUSES, middleRankOf, statusStageOf, type WorkflowStatus } from '@/lib/workflow-statuses'

/** The status and the assignee of the open book in the bar, only to be read: they are changed in the status panel.
 *  They also keep the links to other books away from the page buttons. The assignee gives way first. */
export function BookStatusLabel({
  value,
  mixed,
  statuses = DEFAULT_STATUSES,
  assignee,
}: {
  value: string | null
  /** The pages have different statuses; `value` is then ignored. */
  mixed: boolean
  statuses?: readonly WorkflowStatus[]
  /** Its name, or null where books are not assigned. */
  assignee: string | null
}) {
  const t = useTranslations('Editor')
  const tb = useTranslations('Books')
  const labels = useStatusLabels(statuses)
  return (
    <div data-testid="bar-book-status" className="flex-none flex @max-[23.5rem]:hidden items-center gap-1.5 text-xs text-[var(--ds-fg-muted)]">
      {mixed ? (
        <span className="whitespace-nowrap">{t('bookStatusMixed')}</span>
      ) : (
        <StatusBadge status={value} stage={statusStageOf(statuses, value)} middleRank={middleRankOf(statuses, value)} label={labels.label(value)} />
      )}
      {assignee !== null && (
        <span title={tb('assigneeShort', { name: assignee })} className="inline-flex @max-[31rem]:hidden @min-[46rem]:@max-[50rem]:hidden items-center gap-0.5 min-w-0">
          <UserRound aria-hidden className="w-3.5 h-3.5 flex-none" />
          <span className="truncate max-w-28">{assignee}</span>
        </span>
      )}
    </div>
  )
}
