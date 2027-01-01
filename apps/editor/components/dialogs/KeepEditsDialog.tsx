import { useTranslations } from 'use-intl'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'

/**
 * Why the edits on the screen have to be kept by hand:
 * `changed`: the file was saved from elsewhere, and nothing was written;
 * `signIn`: the sign-in has run out, and the browser could not keep the edits across a new one.
 */
export type KeepEditsReason = 'changed' | 'signIn'

const button = 'px-3 py-1.5 text-sm rounded transition-colors cursor-pointer'
const plain = `${button} border border-[var(--ds-border)] text-[var(--ds-fg)] hover:bg-[var(--ds-surface)]`

/** Offers the XML for download. It stays open afterwards, so that the next step can be read. */
export function KeepEditsDialog({
  reason,
  onClose,
  onDownload,
  onSignIn,
}: {
  reason: KeepEditsReason | null
  onClose: () => void
  onDownload: () => void
  onSignIn: () => void
}) {
  const t = useTranslations('KeepEdits')
  return (
    <Dialog open={reason !== null} onOpenChange={(open) => !open && onClose()}>
      {reason && (
        <DialogContent data-testid="keep-edits-dialog" className="text-[var(--ds-fg)]">
          <DialogHeader>
            <DialogTitle>{t(`${reason}Title`)}</DialogTitle>
            <DialogDescription className="text-[var(--ds-fg-muted)]">{t(`${reason}Body`)}</DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2 sm:space-x-0 flex-wrap">
            <button type="button" className={plain} onClick={onClose}>
              {t('close')}
            </button>
            {reason === 'signIn' && (
              <button type="button" className={plain} onClick={onSignIn}>
                {t('goToSignIn')}
              </button>
            )}
            <button type="button" className={`${button} bg-[var(--ds-primary)] text-white hover:bg-[var(--ds-primary-hover)]`} onClick={onDownload}>
              {t('downloadXml')}
            </button>
          </DialogFooter>
        </DialogContent>
      )}
    </Dialog>
  )
}
