'use client'

import { useTranslations } from 'next-intl'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { AlertTriangle } from 'lucide-react'
import type { ValidationIssue } from '@/lib/validation/schematron'

interface ValidationDialogProps {
  open: boolean
  issues: ValidationIssue[]
  onCancel: () => void
  onSaveAnyway: () => void
}

// Shown when the document about to be saved breaks a Schematron rule. The
// user can go back and fix it (default) or save anyway.
export function ValidationDialog({ open, issues, onCancel, onSaveAnyway }: ValidationDialogProps) {
  const t = useTranslations('Validation')

  return (
    <Dialog open={open} onOpenChange={o => !o && onCancel()}>
      <DialogContent className="sm:max-w-[600px]">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <AlertTriangle className="w-5 h-5 text-amber-500" />
            {t('title', { count: issues.length })}
          </DialogTitle>
        </DialogHeader>

        <p className="text-sm text-[var(--ds-fg-muted)]">{t('description')}</p>

        <ul className="max-h-[50vh] overflow-y-auto space-y-2" data-testid="validation-issues">
          {issues.map((issue, i) => (
            <li
              key={i}
              className="p-3 rounded-lg border border-[var(--ds-border)] bg-[var(--ds-surface)]"
            >
              <span className="inline-block mr-2 px-1.5 py-0.5 rounded text-xs font-mono bg-[var(--ds-surface-2)] text-[var(--ds-fg)]">
                {issue.id}
              </span>
              <span className="text-sm text-[var(--ds-fg)]">{issue.message}</span>
            </li>
          ))}
        </ul>

        <div className="flex justify-end gap-2 pt-2">
          <button
            onClick={onSaveAnyway}
            className="px-4 py-2 text-sm rounded-lg border border-[var(--ds-border)] text-[var(--ds-fg-muted)] hover:bg-[var(--ds-surface-2)] cursor-pointer"
          >
            {t('saveAnyway')}
          </button>
          <button
            onClick={onCancel}
            autoFocus
            className="px-4 py-2 text-sm rounded-lg bg-[var(--ds-primary)] text-white hover:opacity-90 cursor-pointer"
          >
            {t('backToEdit')}
          </button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
