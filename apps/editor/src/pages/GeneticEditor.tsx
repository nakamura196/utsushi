// Genetic-edition mode (docs/plans/editor-modes.md). Stage 1 only routes here;
// the book view comes in Stage 2 and the editor itself in Stage 3. Until then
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

  return (
    <main data-editor-mode="genetic" className="min-h-screen flex flex-col items-center justify-center gap-4 p-4 text-center">
      <h1 className="text-xl font-bold">{t('geneticTitle')}</h1>
      <p>{t('geneticNotReady')}</p>
      <p className="text-sm text-gray-600 break-all">
        {owner}/{repo}/{path}
        {config.profile ? ` (${config.profile})` : ''}
      </p>
      <Link href="/github" className="text-[var(--ds-primary)] underline">
        {t('backToGitHub')}
      </Link>
    </main>
  )
}
