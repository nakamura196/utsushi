// Genetic-edition mode (docs/plans/editor-modes.md). The book view is /books
// (Stage 2); the editor itself comes in Stage 3. Until then
// this page opens nothing and saves nothing, so genetic TEI cannot be damaged.

import { useTranslations } from 'use-intl'
import { useSearchParams } from '@/src/navigation'
import { Link } from '@/src/i18n/navigation'
import type { EditorModeConfig } from '@/lib/editor-mode'

export default function GeneticEditor({ config }: { config: EditorModeConfig }) {
  const t = useTranslations('EditorMode')
  const searchParams = useSearchParams()
  const owner = searchParams.get('gh_owner') ?? ''
  const repo = searchParams.get('gh_repo') ?? ''
  const path = searchParams.get('gh_path') ?? ''
  // Page files are <book>/<page>.xml (docs/plans/editor-modes.md).
  const book = path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : ''

  return (
    <main data-editor-mode="genetic" className="min-h-screen flex flex-col items-center justify-center gap-4 p-4 text-center">
      <h1 className="text-xl font-bold">{t('geneticTitle')}</h1>
      <p>{t('geneticNotReady')}</p>
      <p className="text-sm text-gray-600 break-all">
        {owner}/{repo}/{path}
        {config.profile ? ` (${config.profile})` : ''}
      </p>
      {book ? (
        <Link
          href={`/books?${new URLSearchParams({ owner, repo, book }).toString()}`}
          className="text-[var(--ds-primary)] underline"
        >
          {t('backToBook')}
        </Link>
      ) : (
        <Link href="/github" className="text-[var(--ds-primary)] underline">
          {t('backToGitHub')}
        </Link>
      )}
    </main>
  )
}
