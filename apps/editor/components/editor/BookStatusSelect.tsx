// Status of the whole book in the OCR editor, for repositories where one TEI file is one book
// (docs/plans/ocr-books.md, Stage 2). Choosing a value commits it at once (book file + index entry),
// separately from the text; the editor keeps the value and writes it with the next text save.

import { useState } from 'react'
import { useTranslations } from 'use-intl'
import type { OcrBookStatus } from '@/lib/ocr-books'
import type { StatusChange } from '@/lib/status-change'
import { StatusChangeLabel } from '@/components/books/StatusChangeLabel'
import { StatusHistoryButton } from '@/components/books/StatusHistoryButton'
import { useStatusLabels } from '@/lib/use-status-labels'
import { DEFAULT_STATUSES, statusIndexOf, type WorkflowStatus } from '@/lib/workflow-statuses'

export function BookStatusSelect({
  value,
  statuses = DEFAULT_STATUSES,
  changed,
  history,
  onChange,
  disabledReason,
  mixed = false,
}: {
  /** The status in the file; can be one that is not in `statuses` (it is then shown as unknown). */
  value: OcrBookStatus | null
  /** The repository's status list (`.tei-editor.json`), in order. */
  statuses?: readonly WorkflowStatus[]
  /** Who last changed the status, and when (docs/plans/status-by.md). */
  changed?: StatusChange | null
  /** All status changes of the opened book, newest first; the "History" button shows when this is given. */
  history?: readonly StatusChange[]
  /** Commit the new status. Rejects when it was not saved; the selector then shows the old value. */
  onChange: (next: OcrBookStatus | null) => Promise<void>
  /** When set, the selector is disabled and this is its tooltip (trial mode: cannot write). */
  disabledReason?: string
  /** The pages have different statuses (some were given their own in the page list); `value` is then ignored. */
  mixed?: boolean
}) {
  const t = useTranslations('Books')
  const te = useTranslations('Editor')
  const labels = useStatusLabels(statuses)
  const [saving, setSaving] = useState(false)

  const change = async (raw: string) => {
    if (raw === 'mixed') return
    const next = raw === 'unset' ? null : (raw as OcrBookStatus)
    if (next === value && !mixed) return
    setSaving(true)
    try {
      await onChange(next)
    } catch {
      // The caller reports the error; the selector stays on the committed value.
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="flex flex-wrap [flex-direction:var(--line,column)] [align-items:var(--line-align,flex-start)] gap-x-4 gap-y-2 text-sm" data-testid="book-status">
      <h2 className="text-lg font-medium text-[var(--ds-fg)]">{te('bookStatus')}</h2>
      <select
        aria-label={te('bookStatus')}
        value={mixed ? 'mixed' : (value ?? 'unset')}
        disabled={saving || !!disabledReason}
        title={disabledReason}
        onChange={(e) => void change(e.target.value)}
        className="border border-[var(--ds-border)] rounded px-1.5 py-0.5 bg-[var(--ds-surface)] text-[var(--ds-fg)] disabled:opacity-50"
      >
        {mixed && (
          <option value="mixed" disabled>
            {te('bookStatusMixed')}
          </option>
        )}
        <option value="unset">{t('statusUnset')}</option>
        {/* A value that is not in the list stays selectable-looking but is never written unless another is chosen. */}
        {value !== null && statusIndexOf(statuses, value) < 0 && (
          <option value={value} disabled>
            {labels.label(value)}
          </option>
        )}
        {statuses.map((s) => (
          <option key={s.id} value={s.id}>
            {labels.label(s.id)}
          </option>
        ))}
      </select>
      {saving && <span className="whitespace-nowrap text-[var(--ds-fg-muted)]">{te('bookStatusSaving')}</span>}
      {!saving && changed && <StatusChangeLabel by={changed.by ?? changed.who} at={changed.when} className="max-w-full" />}
      {history && <StatusHistoryButton changes={history} statuses={statuses} align="left" />}
    </div>
  )
}
