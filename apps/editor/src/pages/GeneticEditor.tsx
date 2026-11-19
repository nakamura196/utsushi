// Genetic-edition mode (docs/plans/editor-modes.md, Stage 3).
// Stage 3a: open a page in GE Editor TEI profile v1 and show its layers and signs.
// Stage 3b: edit the text, tags, notes and order of signs, and save. Saving is
// allowed only for pages that `openGePage` marks editable (the file round-trips
// through the model), and only when the file on GitHub is still the one opened.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslations } from 'use-intl'
import { useSearchParams } from '@/src/navigation'
import { Link } from '@/src/i18n/navigation'
import type { EditorModeConfig } from '@/lib/editor-mode'
import { useSession, signIn } from '@/lib/session'
import { BookStoreError, readPageText, repoImageObjectUrl, savePage } from '@/lib/book-store'
import { openGePage, type GeLayer, type GePage, type OpenedGePage } from '@/lib/ge-profile'
import { hasChanges, moveSign, updateSign, type SignPatch } from '@/lib/ge-edit'
import { SignEditor } from '@/components/genetic/SignEditor'
import { isAbsoluteUrl, layerColor, layerOfSign } from '@/lib/ge-view'
import { GeViewer, type FocusRequest } from '@/components/genetic/GeViewer'

type Load =
  | { key: string; state: 'loading' }
  | { key: string; state: 'error'; message: string }
  | { key: string; state: 'ready'; opened: Extract<OpenedGePage, { ok: true }> }

/** The page being edited: the file as last read or saved, and the draft. */
interface Edit {
  key: string
  /** The file's text on GitHub as opened or last saved; a save goes ahead only if GitHub still has this. */
  baseText: string
  saved: GePage
  draft: GePage
}

type SaveState =
  | { state: 'idle' }
  | { state: 'saving' }
  | { state: 'saved' }
  | { state: 'error'; code: BookStoreError['code'] | 'other'; message: string }

const buttonClass =
  'px-3 py-1.5 text-sm rounded bg-[var(--ds-primary)] text-white hover:bg-[var(--ds-primary-hover)] cursor-pointer'

function Centered({ children }: { children: React.ReactNode }) {
  return (
    <main data-editor-mode="genetic" className="min-h-screen flex flex-col items-center justify-center gap-4 p-4 text-center">
      {children}
    </main>
  )
}

function LayerRow({
  layer,
  shown,
  active,
  onToggle,
  onActivate,
}: {
  layer: GeLayer
  shown: boolean
  active: boolean
  onToggle: () => void
  onActivate: () => void
}) {
  const t = useTranslations('Genetic')
  return (
    <li
      className={`flex items-center gap-2 px-2 py-1 rounded ${active ? 'bg-[var(--ds-surface)] font-medium' : ''}`}
      data-testid="ge-layer"
    >
      <input type="checkbox" checked={shown} onChange={onToggle} aria-label={t('showLayer', { name: layer.name || layer.id })} />
      <span className="w-3 h-3 rounded-sm shrink-0 border border-[var(--ds-border)]" style={{ background: layerColor(layer) }} />
      <button type="button" className="flex-1 text-left truncate cursor-pointer" onClick={onActivate}>
        {layer.name || <span className="text-[var(--ds-fg-muted)]">{t('noName')}</span>}
        {layer.unlisted && <span className="ml-1 text-xs text-[var(--ds-fg-muted)]">({t('unlisted')})</span>}
      </button>
      <span className="text-xs text-[var(--ds-fg-muted)] tabular-nums">{layer.signs.length}</span>
    </li>
  )
}

export default function GeneticEditor({ config }: { config: EditorModeConfig }) {
  const t = useTranslations('Genetic')
  const tm = useTranslations('EditorMode')
  const searchParams = useSearchParams()
  const { status } = useSession()
  const owner = searchParams.get('gh_owner') ?? ''
  const repo = searchParams.get('gh_repo') ?? ''
  const path = searchParams.get('gh_path') ?? ''
  // Page files are <book>/<page>.xml (docs/plans/editor-modes.md).
  const book = path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : ''
  const key = `${owner}/${repo}/${path}`

  const [load, setLoad] = useState<Load | null>(null)
  const [edit, setEdit] = useState<Edit | null>(null)
  const [save, setSave] = useState<SaveState>({ state: 'idle' })
  const [attempt, setAttempt] = useState(0)
  const [image, setImage] = useState<{ key: string; url?: string; failed?: boolean } | null>(null)
  const [visible, setVisible] = useState<Set<string>>(new Set())
  const [activeLayer, setActiveLayer] = useState<string | null>(null)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [hoverId, setHoverId] = useState<string | null>(null)
  const [focus, setFocus] = useState<FocusRequest | null>(null)
  const listRef = useRef<HTMLOListElement>(null)

  useEffect(() => {
    if (status !== 'authenticated' || !owner || !repo || !path) return
    let cancelled = false
    setLoad({ key, state: 'loading' })
    readPageText(owner, repo, path).then(
      (xml) => {
        if (cancelled) return
        if (xml === null) return setLoad({ key, state: 'error', message: t('notFound', { path }) })
        const opened = openGePage(xml)
        if (!opened.ok) return setLoad({ key, state: 'error', message: t('notProfile', { reason: opened.error }) })
        setLoad({ key, state: 'ready', opened })
        setEdit({ key, baseText: xml, saved: opened.page, draft: opened.page })
        setSave({ state: 'idle' })
        const listed = opened.page.layers.filter((l) => !l.unlisted)
        setVisible(new Set(listed.map((l) => l.id)))
        setActiveLayer(listed[0]?.id ?? opened.page.layers[0]?.id ?? null)
        setSelectedId(null)
      },
      (e) => !cancelled && setLoad({ key, state: 'error', message: e instanceof Error ? e.message : String(e) }),
    )
    return () => {
      cancelled = true
    }
  }, [status, owner, repo, path, key, attempt, t])

  const current = edit?.key === key ? edit : null
  const page = load?.key === key && load.state === 'ready' && current ? current.draft : null
  const editable = load?.key === key && load.state === 'ready' && load.opened.editable
  const dirty = useMemo(() => (current ? hasChanges(current.saved, current.draft) : false), [current])

  const change = (fn: (p: GePage) => GePage) => {
    setEdit((e) => (e && e.key === key ? { ...e, draft: fn(e.draft) } : e))
    setSave((s) => (s.state === 'saved' ? { state: 'idle' } : s))
  }

  const doSave = useCallback(async () => {
    if (!current || !editable || !dirty || save.state === 'saving') return
    setSave({ state: 'saving' })
    try {
      const result = await savePage(owner, repo, path, { expected: current.baseText, page: current.draft })
      // Keep edits made while the save was running: only the saved part becomes the base.
      setEdit((e) =>
        e && e.key === current.key
          ? { ...e, baseText: result.text, saved: result.page, draft: e.draft === current.draft ? result.page : { ...e.draft, updated: result.page.updated } }
          : e,
      )
      setSave({ state: 'saved' })
    } catch (error) {
      setSave({
        state: 'error',
        code: error instanceof BookStoreError ? error.code : 'other',
        message: error instanceof Error ? error.message : String(error),
      })
    }
  }, [current, editable, dirty, save.state, owner, repo, path])

  // Unsaved edits: warn before the tab is closed or reloaded; Ctrl/Cmd+S saves.
  useEffect(() => {
    if (!dirty) return
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault()
      e.returnValue = ''
    }
    window.addEventListener('beforeunload', onBeforeUnload)
    return () => window.removeEventListener('beforeunload', onBeforeUnload)
  }, [dirty])
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
        e.preventDefault()
        void doSave()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [doSave])

  // Resolve the image: an image stored in the (private) repository is read through the API.
  const graphic = page?.graphic ?? ''
  useEffect(() => {
    if (!graphic) return
    const imageKey = `${key}|${graphic}`
    if (isAbsoluteUrl(graphic)) {
      setImage({ key: imageKey, url: graphic })
      return
    }
    let objectUrl: string | null = null
    let cancelled = false
    setImage({ key: imageKey })
    repoImageObjectUrl(owner, repo, book ? `${book}/${graphic}` : graphic).then(
      (u) => {
        if (cancelled) URL.revokeObjectURL(u)
        else setImage({ key: imageKey, url: (objectUrl = u) })
      },
      () => !cancelled && setImage({ key: imageKey, failed: true }),
    )
    return () => {
      cancelled = true
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [owner, repo, book, key, graphic])

  const active = useMemo(() => page?.layers.find((l) => l.id === activeLayer) ?? null, [page, activeLayer])

  // A sign picked on the image: show its layer's list and scroll to it.
  const selectFromImage = (id: string | null) => {
    setSelectedId(id)
    if (!id || !page) return
    const layer = layerOfSign(page, id)
    if (layer) setActiveLayer(layer.id)
  }
  useEffect(() => {
    if (!selectedId) return
    listRef.current?.querySelector(`[data-sign="${CSS.escape(selectedId)}"]`)?.scrollIntoView({ block: 'nearest' })
    // `page`: after a sign is moved, keep it in view.
  }, [selectedId, activeLayer, page])

  // Leaving with unsaved edits asks first (the tab-close case is the beforeunload above).
  const confirmLeave = (e: React.MouseEvent) => {
    if (dirty && !window.confirm(t('leaveUnsaved'))) e.preventDefault()
  }
  const backLink = book ? (
    <Link
      href={`/books?${new URLSearchParams({ owner, repo, book }).toString()}`}
      className="text-[var(--ds-primary)] underline"
      onClick={confirmLeave}
    >
      {tm('backToBook')}
    </Link>
  ) : (
    <Link href="/github" className="text-[var(--ds-primary)] underline" onClick={confirmLeave}>
      {tm('backToGitHub')}
    </Link>
  )

  if (!owner || !repo || !path) {
    return (
      <Centered>
        <p>{t('noFile')}</p>
        {backLink}
      </Centered>
    )
  }
  if (status === 'loading' || (status === 'authenticated' && (!load || load.key !== key || load.state === 'loading'))) {
    return <Centered>{t('loading')}</Centered>
  }
  if (status !== 'authenticated') {
    return (
      <Centered>
        <p>{t('signInRequired')}</p>
        <button type="button" className={buttonClass} onClick={() => signIn('github')}>
          {t('signIn')}
        </button>
      </Centered>
    )
  }
  if (load!.state === 'error') {
    return (
      <Centered>
        <p className="text-red-700 dark:text-red-400 break-all" role="alert">
          {load!.message}
        </p>
        <button type="button" className={buttonClass} onClick={() => setAttempt((n) => n + 1)}>
          {t('retry')}
        </button>
        {backLink}
      </Centered>
    )
  }

  const opened = (load as Extract<Load, { state: 'ready' }>).opened
  if (!page) return <Centered>{t('loading')}</Centered>
  const p = page
  const selectedLayer = selectedId ? layerOfSign(p, selectedId) : undefined
  const selectedIndex = selectedLayer ? selectedLayer.signs.findIndex((s) => s.id === selectedId) : -1
  const selected = selectedLayer && selectedIndex >= 0 ? selectedLayer.signs[selectedIndex] : null
  const imageReady = image?.key === `${key}|${p.graphic}` ? image : null
  const signCount = p.layers.reduce((n, l) => n + l.signs.length, 0)

  return (
    <main data-editor-mode="genetic" className="h-screen flex flex-col bg-[var(--ds-bg)]">
      <header className="px-3 py-2 border-b border-[var(--ds-border)] flex flex-wrap items-center gap-x-4 gap-y-1">
        <h1 className="text-base font-bold truncate min-w-0" title={p.title}>
          {p.title || path}
        </h1>
        <span className="text-xs text-[var(--ds-fg-muted)] break-all">
          {owner}/{repo}/{path}
          {config.profile ? ` (${config.profile})` : ''}
        </span>
        <span className="text-xs text-[var(--ds-fg-muted)]">{t('counts', { layers: p.layers.length, signs: signCount })}</span>
        <span className="ml-auto flex items-center gap-3 text-sm">
          {opened.editable && (
            <>
              <span className="text-xs text-[var(--ds-fg-muted)]" data-testid="ge-save-status" role="status">
                {save.state === 'saving'
                  ? t('saving')
                  : dirty
                    ? t('unsaved')
                    : save.state === 'saved'
                      ? t('saved')
                      : ''}
              </span>
              <button
                type="button"
                className={`${buttonClass} disabled:opacity-40 disabled:cursor-not-allowed`}
                disabled={!dirty || save.state === 'saving'}
                onClick={() => void doSave()}
                title={t('saveShortcut')}
              >
                {t('save')}
              </button>
              {dirty && save.state !== 'saving' && (
                <button
                  type="button"
                  className="text-xs underline cursor-pointer"
                  onClick={() => {
                    if (window.confirm(t('discardConfirm'))) {
                      setEdit((e) => (e ? { ...e, draft: e.saved } : e))
                      setSave({ state: 'idle' })
                    }
                  }}
                >
                  {t('discard')}
                </button>
              )}
            </>
          )}
          {backLink}
        </span>
      </header>

      {save.state === 'error' && (
        <div
          className="px-3 py-1.5 text-sm bg-red-50 dark:bg-red-950 border-b border-red-300 dark:border-red-800 flex flex-wrap items-center gap-x-3"
          role="alert"
          data-testid="ge-save-error"
        >
          <p className="break-all">{save.code === 'changed' ? t('saveChanged') : save.code === 'unauthorized' ? t('saveSignIn') : t('saveFailed', { reason: save.message })}</p>
          {save.code === 'changed' && (
            <button
              type="button"
              className="text-xs underline cursor-pointer"
              onClick={() => {
                if (window.confirm(t('reloadConfirm'))) setAttempt((n) => n + 1)
              }}
            >
              {t('reload')}
            </button>
          )}
          {save.code === 'unauthorized' && (
            <button type="button" className="text-xs underline cursor-pointer" onClick={() => signIn('github')}>
              {t('signIn')}
            </button>
          )}
        </div>
      )}

      {opened.editable ? null : (
        <div
          className="px-3 py-1.5 text-sm bg-amber-50 dark:bg-amber-950 border-b border-amber-300 dark:border-amber-800"
          data-testid="ge-read-only"
          role="status"
        >
          <p>{t('cannotSave')}</p>
          <details className="mt-1">
            <summary className="cursor-pointer text-xs">{t('differenceDetails')}</summary>
            <pre className="text-xs whitespace-pre-wrap break-all mt-1">
              {t('differenceFile')}: {opened.difference.file ?? '—'}
              {'\n'}
              {t('differenceWritten')}: {opened.difference.written ?? '—'}
            </pre>
          </details>
        </div>
      )}

      <div className="flex-1 min-h-0 flex flex-col lg:flex-row">
        <section className="flex-1 min-h-[50vh] lg:min-h-0">
          {imageReady?.failed ? (
            <div className="h-full flex items-center justify-center text-sm text-[var(--ds-fg-muted)] p-4 break-all">
              {t('imageFailed', { url: p.graphic })}
            </div>
          ) : imageReady?.url ? (
            <GeViewer
              page={p}
              imageUrl={imageReady.url}
              visible={visible}
              selectedId={selectedId}
              hoverId={hoverId}
              focus={focus}
              onSelect={selectFromImage}
              onImageError={() => setImage({ key: `${key}|${p.graphic}`, failed: true })}
            />
          ) : (
            <div className="h-full flex items-center justify-center text-sm text-[var(--ds-fg-muted)]">{t('loading')}</div>
          )}
        </section>

        <aside className="lg:w-96 shrink-0 border-t lg:border-t-0 lg:border-l border-[var(--ds-border)] flex flex-col min-h-0 max-h-[50vh] lg:max-h-none">
          <div className="p-2 border-b border-[var(--ds-border)]">
            <h2 className="text-sm font-bold px-2 pb-1">{t('layers')}</h2>
            {p.layers.length === 0 ? (
              <p className="text-sm text-[var(--ds-fg-muted)] px-2">{t('noLayers')}</p>
            ) : (
              <ul className="text-sm">
                {p.layers.map((l) => (
                  <LayerRow
                    key={l.id}
                    layer={l}
                    shown={visible.has(l.id)}
                    active={l.id === activeLayer}
                    onActivate={() => setActiveLayer(l.id)}
                    onToggle={() =>
                      setVisible((v) => {
                        const next = new Set(v)
                        if (next.has(l.id)) next.delete(l.id)
                        else next.add(l.id)
                        return next
                      })
                    }
                  />
                ))}
              </ul>
            )}
          </div>

          {active && (
            <div className="flex-1 min-h-0 flex flex-col">
              <h2 className="text-sm font-bold px-4 py-2">{t('signsOf', { name: active.name || active.id })}</h2>
              {active.signs.length === 0 ? (
                <p className="text-sm text-[var(--ds-fg-muted)] px-4">{t('noSigns')}</p>
              ) : (
                <ol ref={listRef} className="flex-1 min-h-0 overflow-y-auto text-sm px-2 pb-2" data-testid="ge-signs">
                  {active.signs.map((s, i) => (
                    <li key={s.id} data-sign={s.id}>
                      <button
                        type="button"
                        className={`w-full text-left px-2 py-1 rounded flex gap-2 cursor-pointer ${
                          s.id === selectedId ? 'bg-[var(--ds-primary)] text-white' : 'hover:bg-[var(--ds-surface)]'
                        }`}
                        onMouseEnter={() => setHoverId(s.id)}
                        onMouseLeave={() => setHoverId((h) => (h === s.id ? null : h))}
                        onClick={() => {
                          setSelectedId(s.id)
                          setFocus((f) => ({ id: s.id, n: (f?.n ?? 0) + 1 }))
                          if (!visible.has(active.id)) setVisible((v) => new Set(v).add(active.id))
                        }}
                      >
                        <span className="w-8 shrink-0 text-right tabular-nums opacity-60">{i + 1}</span>
                        <span className="flex-1 min-w-0">
                          <span className="block break-words">{s.text || <span className="opacity-60">{t('noText')}</span>}</span>
                          {(s.tags.length > 0 || s.shape.kind !== 'rect') && (
                            <span className="block text-xs opacity-70">
                              {s.shape.kind !== 'rect' && t(`shape.${s.shape.kind}`)}
                              {s.shape.kind !== 'rect' && s.tags.length > 0 && ' · '}
                              {s.tags.join(' ')}
                            </span>
                          )}
                          {s.notes.map((n, k) => (
                            <span key={k} className="block text-xs italic opacity-80">
                              {t('note')}: {n}
                            </span>
                          ))}
                        </span>
                      </button>
                    </li>
                  ))}
                </ol>
              )}
            </div>
          )}

          {selected && selectedLayer && selectedLayer.id === activeLayer && (
            <SignEditor
              key={selected.id}
              sign={selected}
              index={selectedIndex}
              count={selectedLayer.signs.length}
              disabled={!opened.editable}
              onChange={(patch: SignPatch) => change((d) => updateSign(d, selected.id, patch))}
              onMove={(delta) => change((d) => moveSign(d, selected.id, delta))}
            />
          )}
        </aside>
      </div>
    </main>
  )
}
