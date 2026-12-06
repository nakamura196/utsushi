'use client'

// The status as a small pill, coloured by its position in the status list (docs/plans/workflow-status.md (a)).

import { middleTone } from '@/components/books/status-tones'
import type { StatusStage } from '@/lib/workflow-statuses'

/** Colours follow the position in the status list: the last is green, those between are `middleTone`, the first is grey. */
export function statusBadgeStyle(stage: StatusStage, middleRank = 0): { pill: string; dot: string } {
  if (stage === 'last') {
    return {
      pill: 'bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800',
      dot: 'bg-emerald-500',
    }
  }
  if (stage === 'middle') {
    const { pill, dot } = middleTone(middleRank)
    return { pill, dot }
  }
  if (stage === 'unset') {
    return {
      pill: 'bg-transparent text-[var(--ds-fg-muted)] border-dashed border-[var(--ds-border)]',
      dot: 'border border-neutral-400',
    }
  }
  if (stage === 'unknown') {
    return {
      pill: 'bg-transparent text-red-800 border-dashed border-red-300 dark:text-red-300 dark:border-red-800',
      dot: 'bg-red-400',
    }
  }
  return {
    pill: 'bg-[var(--ds-surface)] text-[var(--ds-fg-muted)] border-[var(--ds-border)]',
    dot: 'bg-neutral-400',
  }
}

export function StatusBadge({
  status,
  stage,
  label,
  middleRank = 0,
}: {
  status: string | null
  stage: StatusStage
  label: string
  middleRank?: number
}) {
  const { pill, dot } = statusBadgeStyle(stage, middleRank)
  return (
    <span
      className={`inline-flex items-center gap-1 px-1.5 py-0.5 text-[10px] font-medium rounded-full border shrink-0 whitespace-nowrap ${pill}`}
      data-page-status={status ?? 'unset'}
    >
      <span className={`w-1.5 h-1.5 rounded-full ${dot}`} aria-hidden />
      {label}
    </span>
  )
}

