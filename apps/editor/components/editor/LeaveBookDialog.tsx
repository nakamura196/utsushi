import { useEffect, useState } from 'react'
import { useTranslations } from 'use-intl'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'

const button = 'px-3 py-1.5 text-sm rounded border transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed'
const red = `${button} border-red-600 text-red-600 hover:bg-red-50 dark:hover:bg-red-950`
const plain = `${button} border-[var(--ds-fg)] text-[var(--ds-fg)] hover:bg-[var(--ds-surface)]`

/** Going to another book or to the book list with edits that are not saved: save them first, give them up, or stay. Giving them up is asked twice. */
export function LeaveBookDialog({
  open,
  current,
  next,
  readings,
  saving,
  onSave,
  onDiscard,
  onStay,
}: {
  open: boolean
  current: string
  next: string
  /** There are OCR readings too, which saving does not keep. */
  readings: boolean
  saving: boolean
  onSave: () => void
  onDiscard: () => void
  onStay: () => void
}) {
  const t = useTranslations('Editor')
  const [discarding, setDiscarding] = useState(false)
  useEffect(() => {
    if (open) setDiscarding(false)
  }, [open])
  return (
    <Dialog open={open} onOpenChange={(o) => !o && !saving && onStay()}>
      <DialogContent data-testid="leave-book-dialog" className="text-[var(--ds-fg)]">
        <DialogHeader>
          <DialogTitle>{t('leaveBookTitle', { next })}</DialogTitle>
          <DialogDescription className="text-[var(--ds-fg-muted)]">
            {discarding ? t('leaveBookDiscardBody', { current }) : t('leaveBookBody', { current })}
            {readings && <span className="block mt-2">{t('leaveBookReadings')}</span>}
          </DialogDescription>
        </DialogHeader>
        {discarding ? (
          <DialogFooter className="gap-2 sm:space-x-0 flex-wrap">
            <button type="button" autoFocus className={plain} onClick={() => setDiscarding(false)}>
              {t('leaveBookBack')}
            </button>
            <button type="button" className={red} onClick={onDiscard} data-testid="leave-book-discard-ok">
              {t('leaveBookDiscardOk')}
            </button>
          </DialogFooter>
        ) : (
          <DialogFooter className="gap-2 sm:space-x-0 flex-wrap">
            <button type="button" className={plain} disabled={saving} onClick={onStay}>
              {t('leaveBookStay')}
            </button>
            <button
              type="button"
              className={red}
              disabled={saving}
              onClick={() => setDiscarding(true)}
              data-testid="leave-book-discard"
            >
              {t('leaveBookDiscard')}
            </button>
            <button
              type="button"
              className={`${button} border-[var(--ds-primary)] bg-[var(--ds-primary)] text-white hover:bg-[var(--ds-primary-hover)]`}
              disabled={saving}
              onClick={onSave}
              data-testid="leave-book-save"
            >
              {saving ? t('saving') : t('leaveBookSave')}
            </button>
          </DialogFooter>
        )}
      </DialogContent>
    </Dialog>
  )
}
