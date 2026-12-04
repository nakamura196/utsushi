'use client'

// What pressing Save does in trial mode (docs/plans/public-trial.md, C): instead of a greyed-out button,
// a dialog says why nothing is committed and what can be done. Signed out: sign in (the editor keeps the
// changes across the sign-in, lib/save-draft.ts) or download. Signed in without push access: download.
// Step (2), "Save to your fork", goes in the marked place below.

import { useTranslations } from 'use-intl'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import type { RepoAccess } from '@/lib/repo-access'

const primaryClass =
  'px-3 py-1.5 text-sm bg-[var(--ds-primary)] text-white rounded hover:bg-[var(--ds-primary-hover)] transition-colors cursor-pointer'
const secondaryClass =
  'px-3 py-1.5 text-sm rounded border border-[var(--ds-border)] text-[var(--ds-fg)] hover:bg-[var(--ds-surface)] transition-colors cursor-pointer'

export function TrialSaveDialog({
  open,
  onOpenChange,
  owner,
  repo,
  access,
  signedIn,
  onSignIn,
  onDownload,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  owner: string
  repo: string
  access: RepoAccess | null
  signedIn: boolean
  /** Keep the changes (lib/save-draft.ts) and go to sign-in. */
  onSignIn: () => void
  onDownload: () => void
}) {
  const t = useTranslations('Trial')
  const templateHref = `https://github.com/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/generate`
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent data-testid="trial-save-dialog" className="text-[var(--ds-fg)]">
        <DialogHeader>
          <DialogTitle>{signedIn ? t('dialogNoAccessTitle') : t('dialogSignInTitle')}</DialogTitle>
          <DialogDescription className="text-[var(--ds-fg-muted)]">
            {signedIn
              ? t('dialogNoAccessBody', { repo: `${owner}/${repo}` })
              : t('dialogSignInBody', { repo: `${owner}/${repo}` })}
          </DialogDescription>
        </DialogHeader>
        <DialogFooter className="gap-2 sm:space-x-0 flex-wrap">
          <button type="button" className={secondaryClass} onClick={() => onOpenChange(false)}>
            {t('cancel')}
          </button>
          {access?.isTemplate && (
            <a href={templateHref} target="_blank" rel="noreferrer" className={`${secondaryClass} text-center`}>
              {t('useTemplate')}
            </a>
          )}
          {/* Step (2): "Save to your fork" goes here, for a signed-in user without push access. */}
          <button
            type="button"
            className={secondaryClass}
            onClick={() => {
              onDownload()
              onOpenChange(false)
            }}
          >
            {t('downloadXml')}
          </button>
          {!signedIn && (
            <button type="button" className={primaryClass} onClick={onSignIn}>
              {t('signInAndSave')}
            </button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

/** The tooltip of the save button in trial mode. */
export function trialSaveTitle(t: (key: 'saveTitleSignedOut' | 'saveTitleNoAccess') => string, signedIn: boolean): string {
  return signedIn ? t('saveTitleNoAccess') : t('saveTitleSignedOut')
}
