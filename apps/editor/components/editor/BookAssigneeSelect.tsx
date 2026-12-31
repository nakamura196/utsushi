// The assignee of the whole book in the OCR editor, next to the status (docs/plans/workflow-status.md (c)).
// Only with `"assignment": true` in `.tei-editor.json`. Applying commits at once (book file + index entry); the editor
// keeps the new change in memory and writes it with the next text save, like the status.
// The header bar shows only a small button with the current assignee; the chooser opens below it, so the bar keeps
// the few controls used while correcting (the header plan of #108).

import { useEffect, useRef, useState } from 'react'
import { useTranslations } from 'use-intl'
import { ChevronDown } from 'lucide-react'
import { AssigneeChooser } from '@/components/books/AssigneeChooser'
import { listCollaborators } from '@/lib/collaborators'
import type { Assignee } from '@/lib/assignment-change'

export function BookAssigneeSelect({
  owner,
  repo,
  current,
  onChange,
  disabledReason,
  several = false,
  align = 'right',
  heading,
}: {
  owner: string
  repo: string
  /** The current assignee as text. */
  current?: string
  /** Commit the new assignee (null clears). Rejects when it was not saved. */
  onChange: (assignee: Assignee | null) => Promise<void>
  disabledReason?: string
  /** The pages have different assignees (some were given their own in the page list). */
  several?: boolean
  /** The side of the button that the chooser lines up with. */
  align?: 'left' | 'right'
  /** A heading over the button, which then shows the name alone. */
  heading?: string
}) {
  const t = useTranslations('Books')
  const [collaborators, setCollaborators] = useState<string[]>([])
  const [saving, setSaving] = useState(false)
  const [open, setOpen] = useState(false)
  const boxRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    let cancelled = false
    if (!disabledReason) void listCollaborators(owner, repo).then((c) => !cancelled && setCollaborators(c))
    return () => {
      cancelled = true
    }
  }, [owner, repo, disabledReason])
  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])
  const name = several ? t('assigneeSeveral') : current || t('assigneeNone')
  return (
    <div className={`relative flex-shrink-0 ${heading ? 'flex flex-wrap [flex-direction:var(--line,column)] [align-items:var(--line-align,flex-start)] gap-x-4 gap-y-3' : ''}`} ref={boxRef} data-testid="book-assignee">
      {heading && <h2 className="text-lg font-medium text-[var(--ds-fg)]">{heading}</h2>}
      <button
        type="button"
        className="inline-flex items-center gap-1 px-2 py-1 rounded text-sm border border-[var(--ds-border)] hover:bg-[var(--ds-surface-2)] cursor-pointer max-w-44"
        aria-expanded={open}
        aria-haspopup="dialog"
        title={t('assigneeShort', { name })}
        aria-label={heading && t('assigneeShort', { name })}
        onClick={() => setOpen((o) => !o)}
        data-testid="book-assignee-toggle"
      >
        <span className="truncate">{heading ? name : t('assigneeShort', { name })}</span>
        <ChevronDown aria-hidden className="w-3.5 h-3.5 flex-shrink-0" />
      </button>
      {open && (
        <div
          role="dialog"
          aria-label={t('assignee')}
          className={`absolute ${align === 'left' ? 'left-0' : 'right-0'} top-full mt-1 z-50 w-72 p-3 rounded border border-[var(--ds-border)] bg-[var(--ds-surface)] shadow-lg`}
        >
          <AssigneeChooser
            // A new current value (after a save) starts the chooser from it.
            key={current ?? ''}
            label={t('assignee')}
            collaborators={collaborators}
            current={current}
            busy={saving}
            disabledReason={disabledReason}
            onApply={async (a) => {
              setSaving(true)
              try {
                await onChange(a)
                setOpen(false)
              } finally {
                setSaving(false)
              }
            }}
          />
        </div>
      )}
      {current && <span className="sr-only" data-testid="book-assignee-current">{current}</span>}
    </div>
  )
}
