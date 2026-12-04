// Status of the whole book in the OCR editor, for repositories where one TEI file is one book
// (docs/plans/ocr-books.md, Stage 2). Choosing a value commits it at once (book file + index entry),
// separately from the text; the editor keeps the value and writes it with the next text save.

import { useState } from 'react'
import { useTranslations } from 'use-intl'
import { OCR_BOOK_STATUSES, type OcrBookStatus } from '@/lib/ocr-books'
import type { StatusChange } from '@/lib/status-change'
import { StatusChangeLabel } from '@/components/books/StatusChangeLabel'

const LABEL_KEYS: Record<OcrBookStatus | 'unset', string> = {
  unset: 'statusUnset',
  todo: 'statusTodo',
  'in-progress': 'statusInProgress',
  done: 'statusDone',
}

export function BookStatusSelect({
  value,
  changed,
  onChange,
  disabledReason,
}: {
  value: OcrBookStatus | null
  /** Who last changed the status, and when (docs/plans/status-by.md). */
  changed?: StatusChange | null
  /** Commit the new status. Rejects when it was not saved; the selector then shows the old value. */
  onChange: (next: OcrBookStatus | null) => Promise<void>
  /** When set, the selector is disabled and this is its tooltip (trial mode: cannot write). */
  disabledReason?: string
}) {
  const t = useTranslations('Books')
  const te = useTranslations('Editor')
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
        {OCR_BOOK_STATUSES.map((s) => (
          <option key={s} value={s}>
            {t(LABEL_KEYS[s])}
          </option>
        ))}
      </select>
      {saving && <span className="whitespace-nowrap text-[var(--ds-fg-muted)]">{te('bookStatusSaving')}</span>}
      {!saving && changed && <StatusChangeLabel by={changed.by ?? changed.who} at={changed.when} className="max-w-40" />}
    </label>
  )
}
