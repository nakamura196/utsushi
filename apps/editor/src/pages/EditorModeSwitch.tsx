// The /editor route: picks the editor from the repository's `.tei-editor.json`
// (lib/editor-mode.ts). Each mode is its own lazy chunk, so the OCR editor does
// not load genetic-mode code and the reverse.
//
// The OCR editor (./Editor) is not changed by this. It is shown right away when
// no GitHub file is in the URL (samples, local files) or nobody is signed in,
// and after the lookup when the repository has no `.tei-editor.json`.
// A config file that cannot be read shows an error instead of falling back to OCR.

import { lazy, Suspense, useCallback, useEffect, useState } from 'react'
import { useTranslations } from 'use-intl'
import { useSearchParams } from '@/src/navigation'
import { useSession } from '@/lib/session'
import {
  DEFAULT_MODE_CONFIG,
  ModeConfigError,
  booksConfigOf,
  resolveEditorMode,
  type EditorModeConfig,
} from '@/lib/editor-mode'
import { repoKey } from '@/lib/book-status-target'

const loadOcrEditor = () => import('./Editor')
const OcrEditor = lazy(loadOcrEditor)
const GeneticEditor = lazy(() => import('./GeneticEditor'))

function Loading() {
  return <div className="flex items-center justify-center h-screen">Loading...</div>
}

type State =
  | { status: 'pending' }
  | { status: 'ready'; key: string; config: EditorModeConfig }
  | { status: 'error'; key: string; error: ModeConfigError }

export default function EditorModeSwitch() {
  const searchParams = useSearchParams()
  const { status: sessionStatus } = useSession()
  const t = useTranslations('EditorMode')
  const owner = searchParams.get('gh_owner')
  const repo = searchParams.get('gh_repo')
  const branch = (searchParams.get('gh_branch') || searchParams.get('branch') || '').trim() || undefined
  const needsLookup = Boolean(owner && repo) && sessionStatus === 'authenticated'
  const key = repoKey(owner ?? '', repo ?? '', branch)

  const [state, setState] = useState<State>({ status: 'pending' })
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    if (!needsLookup || !owner || !repo) return
    // Fetch the OCR chunk alongside the lookup; most repositories use it.
    void loadOcrEditor()
    let cancelled = false
    const lookup = branch ? resolveEditorMode(owner, repo, undefined, branch) : resolveEditorMode(owner, repo)
    lookup.then(
      (config) => {
        if (!cancelled) setState({ status: 'ready', key, config })
      },
      (error: unknown) => {
        if (cancelled) return
        const e = error instanceof ModeConfigError ? error : new ModeConfigError('fetch-failed', String(error))
        setState({ status: 'error', key, error: e })
      },
    )
    return () => {
      cancelled = true
    }
  }, [needsLookup, owner, repo, branch, key, attempt])

  const retry = useCallback(() => {
    setState({ status: 'pending' })
    setAttempt((n) => n + 1)
  }, [])

  // A GitHub file in the URL but the session is still loading: wait, so a
  // genetic repository is never opened in the OCR editor first.
  if (owner && repo && sessionStatus === 'loading') return <Loading />

  let config: EditorModeConfig
  // The repository the config was read from (it can differ from the URL for a moment after "save as").
  let configKey = key
  if (!needsLookup) {
    config = DEFAULT_MODE_CONFIG
  } else if (state.status === 'pending') {
    return <Loading />
  } else if (state.status === 'ready' && state.key !== key) {
    // The repository in the URL changed under an open editor. Inside the editor
    // that only happens after it saved its own document somewhere new, so keep
    // it mounted (and its undo history) until the new repository's mode is known.
    // Arriving from another page mounts this component afresh and waits above.
    config = state.config
    configKey = state.key
  } else if (state.status === 'error') {
    return (
      <div role="alert" className="min-h-screen flex flex-col items-center justify-center gap-4 p-4 text-center">
        <h1 className="text-xl font-bold">{t('errorTitle')}</h1>
        <p>{t('errorBody')}</p>
        <p className="text-sm text-gray-600 break-all">{state.error.message}</p>
        <button
          type="button"
          onClick={retry}
          className="px-4 py-2 rounded bg-[var(--ds-primary)] text-white"
        >
          {t('retry')}
        </button>
      </div>
    )
  } else {
    config = state.config
  }

  return (
    <Suspense fallback={<Loading />}>
      {config.mode === 'genetic' ? (
        <GeneticEditor config={config} />
      ) : (
        <OcrEditor books={needsLookup ? { repoKey: configKey, config: booksConfigOf(config) } : undefined} />
      )}
    </Suspense>
  )
}
