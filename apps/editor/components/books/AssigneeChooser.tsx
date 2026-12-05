'use client'

// Pick who a book (or several books) is assigned to (docs/plans/workflow-status.md (c)): nobody, a collaborator of
// the repository, or free text. Nothing is written until "Assign" is pressed. Used on the book screen (one book)
// and in the book list (the selected books, one commit).

import { useState } from 'react'
import { useTranslations } from 'use-intl'
import { assigneeFrom, type Assignee } from '@/lib/assignment-change'

const NONE = '__none'
const OTHER = '__other'

export function AssigneeChooser({
  collaborators,
  current,
  busy = false,
  disabledReason,
  label,
  applyLabel,
  onApply,
  className = '',
}: {
  /** Logins from the repository's collaborators; empty when they could not be listed (free text still works). */
  collaborators: readonly string[]
  /** The current assignee as text (login or free text), to start from. */
  current?: string
  busy?: boolean
  disabledReason?: string
  /** Visible label before the select; omit to hide it. */
  label?: string
  applyLabel?: string
  /** Rejects when it was not saved; the chooser keeps what was picked. */
  onApply: (assignee: Assignee | null) => Promise<void> | void
  className?: string
}) {
  const t = useTranslations('Books')
  // Until the person changes something, show the current assignee. Derived on every render, not kept in state:
  // the collaborator list arrives after the first render, and the current assignee changes after a save.
  const login = current ? collaborators.find((c) => c.toLowerCase() === current.toLowerCase()) : undefined
  const shown = { choice: !current ? NONE : (login ?? OTHER), text: !current || login ? '' : current }
  const [picked, setPicked] = useState<{ choice: string; text: string } | null>(null)
  const { choice, text } = picked ?? shown
  const setChoice = (c: string) => setPicked({ choice: c, text })
  const setText = (s: string) => setPicked({ choice, text: s })
  const other = choice === OTHER
  const free = text.trim()

  const apply = async () => {
    let assignee: Assignee | null
    if (choice === NONE) assignee = null
    else if (other) assignee = assigneeFrom(free, false)
    else assignee = assigneeFrom(choice, true)
    try {
      await onApply(assignee)
      setPicked(null) // show what was saved, as the caller now passes it in `current`
    } catch {
      // The caller reports the error.
    }
  }

  return (
    <div className={`flex flex-wrap items-center gap-1.5 text-sm ${className}`} data-testid="assignee-chooser">
      {label && <span className="whitespace-nowrap">{label}</span>}
      <select
        aria-label={t('assignee')}
        value={choice}
        disabled={busy || !!disabledReason}
        title={disabledReason}
        onChange={(e) => setChoice(e.target.value)}
        data-testid="assignee-select"
        className="border border-[var(--ds-border)] rounded px-1.5 py-0.5 bg-[var(--ds-surface)] text-[var(--ds-fg)] disabled:opacity-50"
      >
        <option value={NONE}>{t('assigneeNone')}</option>
        {collaborators.map((c) => (
          <option key={c} value={c}>
            {c}
          </option>
        ))}
        <option value={OTHER}>{t('assigneeOther')}</option>
      </select>
      {other && (
        <input
          type="text"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={t('assigneeName')}
          aria-label={t('assigneeName')}
          disabled={busy || !!disabledReason}
          maxLength={100}
          data-testid="assignee-text"
          className="border border-[var(--ds-border)] rounded px-1.5 py-0.5 w-32 bg-[var(--ds-surface)] text-[var(--ds-fg)]"
        />
      )}
      <button
        type="button"
        onClick={() => void apply()}
        disabled={busy || !!disabledReason || (other && !free)}
        title={disabledReason}
        data-testid="assignee-apply"
        className="px-2 py-0.5 rounded border border-[var(--ds-border)] hover:bg-[var(--ds-surface)] cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
      >
        {applyLabel ?? t('assigneeApply')}
      </button>
    </div>
  )
}
