'use client'

// The left pane of /github when nobody is signed in (docs/plans/public-trial.md, B):
// open any public repository by name, or one of the samples. Signing in brings the user's own list.

import { useState } from 'react'
import { useTranslations } from 'use-intl'
import { signIn } from '@/lib/session'
import { SAMPLE_OWNER, SAMPLE_REPO, SAMPLE_REPOS, parseRepoInput, sampleHref } from '@/lib/sample-repos'
import { Link } from '@/src/i18n/navigation'

export function PublicRepoPicker({ onOpen }: { onOpen: (owner: string, repo: string) => void }) {
  const t = useTranslations('GitHubBrowser')
  const tModes = useTranslations('Modes')
  const [text, setText] = useState('')
  const [invalid, setInvalid] = useState(false)

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    const parsed = parseRepoInput(text)
    setInvalid(!parsed)
    if (parsed) onOpen(parsed.owner, parsed.repo)
  }

  return (
    <div className="flex-1 flex flex-col gap-5 rounded-lg border border-[var(--ds-border)] bg-[var(--ds-bg)] p-4 text-sm" data-testid="public-repo-picker">
      <div className="flex flex-col gap-1">
        <h2 className="text-base font-semibold text-[var(--ds-fg)]">{t('publicTitle')}</h2>
        <p className="text-[var(--ds-fg-muted)]">{t('publicIntro')}</p>
      </div>

      <form onSubmit={submit} className="flex flex-col gap-1.5">
        <label htmlFor="public-repo" className="font-medium text-[var(--ds-fg)]">
          {t('repoInputLabel')}
        </label>
        <div className="flex gap-2">
          <input
            id="public-repo"
            value={text}
            onChange={(e) => {
              setText(e.target.value)
              setInvalid(false)
            }}
            placeholder="owner/repository"
            autoComplete="off"
            spellCheck={false}
            aria-invalid={invalid}
            aria-describedby={invalid ? 'public-repo-error' : undefined}
            className="flex-1 min-w-0 px-2 py-1.5 rounded border border-[var(--ds-border)] bg-[var(--ds-surface)] text-[var(--ds-fg)] font-mono"
          />
          <button
            type="submit"
            className="shrink-0 px-3 py-1.5 rounded bg-[var(--ds-primary)] text-white hover:bg-[var(--ds-primary-hover)] cursor-pointer"
          >
            {t('openRepo')}
          </button>
        </div>
        {invalid && (
          <p id="public-repo-error" role="alert" className="text-red-700 dark:text-red-400">
            {t('invalidRepo')}
          </p>
        )}
      </form>

      <div className="flex flex-col gap-2">
        <h3 className="font-medium text-[var(--ds-fg)]">{t('samplesTitle')}</h3>
        <button
          type="button"
          onClick={() => onOpen(SAMPLE_OWNER, SAMPLE_REPO)}
          className="self-start font-mono text-xs text-[var(--ds-primary)] hover:underline cursor-pointer"
        >
          {SAMPLE_OWNER}/{SAMPLE_REPO}
        </button>
        <ul className="flex flex-col gap-2">
          {SAMPLE_REPOS.map((s) => (
            <li key={s.mode}>
              <Link
                href={sampleHref(s)}
                className="block w-full text-left px-3 py-2 rounded border border-[var(--ds-border)] hover:bg-[var(--ds-surface)]"
              >
                <span className="block font-medium text-[var(--ds-fg)]">{tModes(`${s.mode}.title`)}</span>
                <span className="block font-mono text-xs text-[var(--ds-fg-muted)]">{s.folder}/</span>
              </Link>
            </li>
          ))}
        </ul>
      </div>

      <div className="mt-auto pt-3 border-t border-[var(--ds-border)] flex flex-col gap-2">
        <p className="text-[var(--ds-fg-muted)]">{t('signInForOwn')}</p>
        <div>
          <button
            type="button"
            onClick={() => signIn('github')}
            className="px-3 py-1.5 rounded border border-[var(--ds-border)] hover:bg-[var(--ds-surface)] cursor-pointer"
          >
            {t('signIn')}
          </button>
        </div>
      </div>
    </div>
  )
}
