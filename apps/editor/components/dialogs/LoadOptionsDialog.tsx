'use client'

import { useTranslations } from 'use-intl'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { FileInput, FilePlus } from 'lucide-react'

interface LoadOptionsDialogProps {
  open: boolean
  onClose: () => void
  onOverwrite: () => void
  onLoadAsNew: () => void
  currentFilePath?: string
  /** There are edits or readings that either choice throws away. */
  losesWork?: boolean
}

export function LoadOptionsDialog({ 
  open, 
  onClose, 
  onOverwrite, 
  onLoadAsNew,
  currentFilePath,
  losesWork = false,
}: LoadOptionsDialogProps) {
  const t = useTranslations('LoadOptions')

  return (
    <Dialog open={open} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-[500px]">
        <DialogHeader>
          <DialogTitle>{t('title')}</DialogTitle>
        </DialogHeader>
        
        <div className="space-y-4">
          <p className="text-sm text-[var(--ds-fg-muted)]">
            {t('description')}
          </p>

          {currentFilePath && (
            <div className="p-3 bg-[var(--ds-surface)] rounded-lg">
              <p className="text-xs text-[var(--ds-fg-muted)] mb-1">
                {t('currentFile')}
              </p>
              <p className="text-sm font-mono text-[var(--ds-fg)]">
                {currentFilePath}
              </p>
            </div>
          )}

          {losesWork && (
            <p role="alert" className="text-sm text-red-700 dark:text-red-300" data-testid="load-loses-work">
              {t('losesWork')}
            </p>
          )}

          <div className="space-y-3">
            <button
              onClick={onOverwrite}
              className="w-full p-4 text-left border border-[var(--ds-border)] rounded-lg hover:border-[var(--ds-primary)] dark:hover:border-[var(--ds-primary)] hover:bg-[var(--ds-surface)] dark:hover:bg-[var(--ds-surface-2)]/20 transition-colors group cursor-pointer"
            >
              <div className="flex items-start gap-3">
                <FileInput className="w-5 h-5 mt-0.5 text-[var(--ds-primary)] dark:text-[var(--ds-primary)]" />
                <div className="flex-1">
                  <h3 className="font-medium text-[var(--ds-fg)] group-hover:text-[var(--ds-primary)] dark:group-hover:text-[var(--ds-primary)]">
                    {t('overwrite.title')}
                  </h3>
                  <p className="text-sm text-[var(--ds-fg-muted)] mt-1">
                    {t('overwrite.description')}
                  </p>
                </div>
              </div>
            </button>

            <button
              onClick={onLoadAsNew}
              className="w-full p-4 text-left border border-[var(--ds-border)] rounded-lg hover:border-[var(--ds-primary)] dark:hover:border-[var(--ds-primary)] hover:bg-[var(--ds-surface)] dark:hover:bg-[var(--ds-surface-2)]/20 transition-colors group cursor-pointer"
            >
              <div className="flex items-start gap-3">
                <FilePlus className="w-5 h-5 mt-0.5 text-[var(--ds-primary)] dark:text-[var(--ds-primary)]" />
                <div className="flex-1">
                  <h3 className="font-medium text-[var(--ds-fg)] group-hover:text-[var(--ds-primary)] dark:group-hover:text-[var(--ds-primary)]">
                    {t('loadAsNew.title')}
                  </h3>
                  <p className="text-sm text-[var(--ds-fg-muted)] mt-1">
                    {t('loadAsNew.description')}
                  </p>
                </div>
              </div>
            </button>
          </div>

          <div className="flex justify-end">
            <Button
              variant="outline"
              onClick={onClose}
            >
              {t('cancel')}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}