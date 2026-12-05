// The assignee of the whole book in the OCR editor, next to the status (docs/plans/workflow-status.md (c)).
// Only with `"assignment": true` in `.tei-editor.json`. Applying commits at once (book file + index entry); the editor
// keeps the new change in memory and writes it with the next text save, like the status.

import { useEffect, useState } from 'react'
import { useTranslations } from 'use-intl'
import { AssigneeChooser } from '@/components/books/AssigneeChooser'
import { listCollaborators } from '@/lib/collaborators'
import type { Assignee } from '@/lib/assignment-change'

export function BookAssigneeSelect({
  owner,
  repo,
  current,
  onChange,
  disabledReason,
}: {
  owner: string
  repo: string
  /** The current assignee as text. */
  current?: string
  /** Commit the new assignee (null clears). Rejects when it was not saved. */
  onChange: (assignee: Assignee | null) => Promise<void>
  disabledReason?: string
}) {
  const t = useTranslations('Books')
  const [collaborators, setCollaborators] = useState<string[]>([])
  const [saving, setSaving] = useState(false)
  useEffect(() => {
    let cancelled = false
    if (!disabledReason) void listCollaborators(owner, repo).then((c) => !cancelled && setCollaborators(c))
    return () => {
      cancelled = true
    }
  }, [owner, repo, disabledReason])
  return (
    <div className="flex items-center gap-1.5 flex-shrink-0" data-testid="book-assignee">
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
          } finally {
            setSaving(false)
          }
        }}
      />
      {current && <span className="sr-only" data-testid="book-assignee-current">{current}</span>}
    </div>
  )
}
