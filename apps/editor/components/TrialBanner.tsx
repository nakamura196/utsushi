'use client'

// The "trial" strip shown when the repository cannot be written to (docs/plans/public-trial.md, C).
// Edits stay in the page; nothing is committed.

import { useTranslations } from 'use-intl'
import { FlaskConical } from 'lucide-react'
import { signIn, useSession } from '@/lib/session'
import { isReadOnly, type RepoAccess } from '@/lib/repo-access'

export function TrialBanner({
  owner,
  repo,
  access,
  className = 'border-b',
}: {
  owner: string
  repo: string
  access: RepoAccess | null
  /** Edges: a strip under a header by default; `rounded border` inside a page. */
  className?: string
}) {
  const t = useTranslations('Trial')
  const { data: session } = useSession()
  if (!isReadOnly(access)) return null
  const templateHref = `https://github.com/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/generate`
  return (
    <div
      role="status"
      data-testid="trial-banner"
      className={`${className} px-3 py-1.5 text-sm border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-700 dark:bg-amber-950/60 dark:text-amber-200 flex flex-wrap items-center gap-x-3 gap-y-1`}
    >
      <span className="inline-flex items-center gap-1.5 font-medium">
        <FlaskConical aria-hidden className="w-4 h-4 shrink-0" />
        {t('label')}
      </span>
      <span>{session ? t('readOnly') : t('signedOut')}</span>
      <span className="flex flex-wrap items-center gap-x-3">
        {!session && (
          <button type="button" className="underline cursor-pointer" onClick={() => signIn('github')}>
            {t('signIn')}
          </button>
        )}
        {access?.isTemplate && (
          <a href={templateHref} target="_blank" rel="noreferrer" className="underline">
            {t('useTemplate')}
          </a>
        )}
      </span>
    </div>
  )
}
