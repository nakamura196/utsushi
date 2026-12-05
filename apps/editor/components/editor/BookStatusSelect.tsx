// Status of the whole book in the OCR editor, for repositories where one TEI file is one book
// (docs/plans/ocr-books.md, Stage 2). Choosing a value commits it at once (book file + index entry),
// separately from the text; the editor keeps the value and writes it with the next text save.

import { useState } from 'react'
import { useTranslations } from 'use-intl'
import type { OcrBookStatus } from '@/lib/ocr-books'
import type { StatusChange } from '@/lib/status-change'
import { StatusChangeLabel } from '@/components/books/StatusChangeLabel'
import { StatusHistoryButton } from '@/components/books/StatusHistory'
import { useStatusLabels } from '@/lib/use-status-labels'
import { DEFAULT_STATUSES, statusIndexOf, type WorkflowStatus } from '@/lib/workflow-statuses'

export function BookStatusSelect({
  value,
  statuses = DEFAULT_STATUSES,
  history = [],
  onChange,
  disabledReason,
}: {
  /** The status in the file; can be one that is not in `statuses` (it is then shown as unknown). */
  value: OcrBookStatus | null
  /** The repository's status list (`.tei-editor.json`), in order. */
  statuses?: readonly WorkflowStatus[]
  /** The recorded status changes, newest first (docs/plans/workflow-status.md, (b)); the first is shown, all in the pop-up. */
  history?: readonly StatusChange[]
  /** Commit the new status. Rejects when it was not saved; the selector then shows the old value. */
  onChange: (next: OcrBookStatus | null) => Promise<void>
  /** When set, the selector is disabled and this is its tooltip (trial mode: cannot write). */
  disabledReason?: string
}) {
  const t = useTranslations('Books')
  const te = useTranslations('Editor')
  const labels = useStatusLabels(statuses)
  const [saving, setSaving] = useState(false)

  const change = async (raw: string) => {
    const next = raw === 'unset' ? null : (raw as OcrBookStatus)
    if (next === value) return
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
    <label className="flex items-center gap-1.5 flex-shrink-0 text-sm" data-testid="book-status">
      <span className="whitespace-nowrap">{te('bookStatus')}</span>
      <select
        value={value ?? 'unset'}
        disabled={saving || !!disabledReason}
        title={disabledReason}
        onChange={(e) => void change(e.target.value)}
        className="border border-[var(--ds-border)] rounded px-1.5 py-0.5 bg-[var(--ds-surface)] text-[var(--ds-fg)] disabled:opacity-50"
      >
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
      {!saving && history[0] && <StatusChangeLabel by={history[0].by ?? history[0].who} at={history[0].when} className="max-w-40" />}
      {history.length > 0 && <StatusHistoryButton changes={history} statuses={statuses} />}
    </label>
  )
}
