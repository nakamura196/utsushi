// Genetic-edition mode (docs/plans/editor-modes.md, Stage 3).
// Stage 3a: open a page in GE Editor TEI profile v1 and show its layers and signs.
// Stage 3b: edit the text, tags, notes and order of signs, and save.
// Stage 3c: draw, reshape and delete signs; undo and redo.
// Stage 3d: add, rename, recolour, reorder and delete layers; move a sign to another layer. Saving is
// allowed only for pages that `openGePage` marks editable (the file round-trips
// through the model), and only when the file on GitHub is still the one opened.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslations } from 'use-intl'
import { errorText } from '@/lib/error-text'
import { ArrowLeft, Layers, Plus } from 'lucide-react'
import { useSearchParams } from '@/src/navigation'
import { Link } from '@/src/i18n/navigation'
import type { EditorModeConfig } from '@/lib/editor-mode'
import { useSession, signIn } from '@/lib/session'
import { BookStoreError, readPageText, repoImageObjectUrl, savePage } from '@/lib/book-store'
import { openGePage, type GeLayer, type GePage, type OpenedGePage } from '@/lib/ge-profile'
import {
  addLayer,
  addSign,
  deleteLayer,
  deleteSign,
  hasChanges,
  idsOnPage,
  layerDeleteBlock,
  moveLayer,
  moveSign,
  moveSignToLayer,
  newLayerId,
  nextLayerColor,
  setShape,
  updateLayer,
  updateSign,
  type SignPatch,
} from '@/lib/ge-edit'
import { LayerEditor } from '@/components/genetic/LayerEditor'
import { SignEditor } from '@/components/genetic/SignEditor'
import { isAbsoluteUrl, layerColor, layerOfSign } from '@/lib/ge-view'
import { GeViewer, type FocusRequest, type GeTool } from '@/components/genetic/GeViewer'
import type { GeShape } from '@/lib/ge-profile'
import { newSignId } from '@/lib/ge-shape'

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
  /** Earlier drafts for undo, newest last, and drafts undone for redo. */
  past: GePage[]
  future: GePage[]
  /** What the last change was; typing into one field of one sign is one undo step. */
  lastKind: string | null
}

const HISTORY = 200
const TOOLS: { tool: GeTool; key: string }[] = [
  { tool: 'select', key: 'v' },
  { tool: 'rect', key: 'r' },
  { tool: 'polygon', key: 'p' },
  { tool: 'polyline', key: 'l' },
]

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
  const te = useTranslations('BookErrors')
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
  const [tool, setTool] = useState<GeTool>('select')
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
        setEdit({ key, baseText: xml, saved: opened.page, draft: opened.page, past: [], future: [], lastKind: null })
        setSave({ state: 'idle' })
        const listed = opened.page.layers.filter((l) => !l.unlisted)
        setVisible(new Set(listed.map((l) => l.id)))
        setActiveLayer(listed[0]?.id ?? opened.page.layers[0]?.id ?? null)
        setSelectedId(null)
      },
      (e) => !cancelled && setLoad({ key, state: 'error', message: errorText(e, te) }),
    )
    return () => {
      cancelled = true
    }
  }, [status, owner, repo, path, key, attempt, t, te])

  const current = edit?.key === key ? edit : null
  const page = load?.key === key && load.state === 'ready' && current ? current.draft : null
  const editable = load?.key === key && load.state === 'ready' && load.opened.editable
  const dirty = useMemo(() => (current ? hasChanges(current.saved, current.draft) : false), [current])

  /**
   * Apply an edit to the draft. `kind` names it for undo: consecutive edits of
   * the same kind (typing into one field) are one step.
   */
  const change = useCallback(
    (fn: (p: GePage) => GePage, kind: string | null = null) => {
      setEdit((e) => {
        if (!e || e.key !== key) return e
        const draft = fn(e.draft)
        if (draft === e.draft) return e
        const merge = kind !== null && kind === e.lastKind
        return {
          ...e,
          draft,
          past: merge ? e.past : [...e.past, e.draft].slice(-HISTORY),
          future: [],
          lastKind: kind,
        }
      })
      setSave((s) => (s.state === 'saved' ? { state: 'idle' } : s))
    },
    [key],
  )
  const undo = useCallback(() => {
    setEdit((e) =>
      e && e.past.length
        ? { ...e, draft: e.past[e.past.length - 1], past: e.past.slice(0, -1), future: [e.draft, ...e.future], lastKind: null }
        : e,
    )
  }, [])
  const redo = useCallback(() => {
    setEdit((e) =>
      e && e.future.length
        ? { ...e, draft: e.future[0], past: [...e.past, e.draft], future: e.future.slice(1), lastKind: null }
        : e,
    )
  }, [])

  const doSave = useCallback(async () => {
    if (!current || !editable || !dirty || save.state === 'saving') return
    setSave({ state: 'saving' })
    try {
      const result = await savePage(owner, repo, path, { expected: current.baseText, page: current.draft })
      // Keep edits made while the save was running: only the saved part becomes the base.
      setEdit((e) =>
        e && e.key === current.key
          ? {
              ...e,
              baseText: result.text,
              saved: result.page,
              draft: e.draft === current.draft ? result.page : { ...e.draft, updated: result.page.updated },
            }
          : e,
      )
      setSave({ state: 'saved' })
    } catch (error) {
      setSave({
        state: 'error',
        code: error instanceof BookStoreError ? error.code : 'other',
        message: errorText(error, te),
      })
    }
  }, [current, editable, dirty, save.state, owner, repo, path, te])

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
      const k = e.key.toLowerCase()
      if ((e.metaKey || e.ctrlKey) && k === 's') {
        e.preventDefault()
        void doSave()
        return
      }
      // The rest are for the image and the list; in a text field the keys type (and undo) as usual.
      const target = e.target as HTMLElement | null
      if (target && (/^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName) || target.isContentEditable)) return
      if (!editableRef.current) return
      if ((e.metaKey || e.ctrlKey) && k === 'z') {
        e.preventDefault()
        if (e.shiftKey) redo()
        else undo()
      } else if ((e.metaKey || e.ctrlKey) && k === 'y') {
        e.preventDefault()
        redo()
      } else if (!e.metaKey && !e.ctrlKey && !e.altKey) {
        const t = TOOLS.find((x) => x.key === k)
        if (t) setTool(t.tool)
        else if (k === 'escape') setTool('select')
        else if ((k === 'delete' || k === 'backspace') && selectedRef.current) {
          e.preventDefault()
          removeSelected()
        }
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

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
  const editableRef = useRef(false)
  editableRef.current = !!editable
  const selectedRef = useRef<string | null>(null)
  selectedRef.current = selectedId

  // A new shape goes to the end of the layer whose signs are listed (the active layer).
  const draw = (shape: GeShape) => {
    if (!activeLayer || !current) return
    const id = newSignId(idsOnPage(current.draft))
    change((d) => addSign(d, activeLayer, shape, id), null)
    setSelectedId(id)
    setVisible((v) => (v.has(activeLayer) ? v : new Set(v).add(activeLayer)))
  }
  const newLayer = () => {
    if (!current) return
    const d = current.draft
    const id = newLayerId(idsOnPage(d))
    change((x) => addLayer(x, id, t('newLayerName', { n: x.layers.length + 1 }), nextLayerColor(x)), null)
    setActiveLayer(id)
    setVisible((v) => new Set(v).add(id))
    setSelectedId(null)
  }
  const removeLayer = (id: string) => {
    if (!current) return
    const layers = current.draft.layers
    const i = layers.findIndex((l) => l.id === id)
    change((d) => deleteLayer(d, id), null)
    const neighbour = layers[i + 1] ?? layers[i - 1]
    setActiveLayer(neighbour && neighbour.id !== id ? neighbour.id : null)
  }
  const moveSelectedToLayer = (layerId: string) => {
    const id = selectedRef.current
    if (!id) return
    change((d) => moveSignToLayer(d, id, layerId), null)
    setActiveLayer(layerId)
    setVisible((v) => (v.has(layerId) ? v : new Set(v).add(layerId)))
  }
  const removeSelected = () => {
    const id = selectedRef.current
    if (!id) return
    change((d) => deleteSign(d, id), null)
    setSelectedId(null)
  }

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

  const headerBackLink = (
    <Link
      href={book ? `/books?${new URLSearchParams({ owner, repo, book }).toString()}` : '/github'}
      className="inline-flex items-center gap-1 px-2 py-1 -ml-1 rounded text-sm text-[var(--ds-fg-muted)] hover:text-[var(--ds-fg)] hover:bg-[var(--ds-surface)]"
      onClick={confirmLeave}
    >
      <ArrowLeft aria-hidden className="w-4 h-4" />
      {book ? tm('backToBook') : tm('backToGitHub')}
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
        {headerBackLink}
        {/* The repository path is for the curious; it stays in the tooltip. */}
        <h1
          className="text-base font-bold truncate min-w-0"
          title={`${owner}/${repo}/${path}${config.profile ? ` (${config.profile})` : ''}`}
        >
          {p.title || path}
        </h1>
        {(p.layers.length > 0 || signCount > 0) && (
          <span className="text-xs text-[var(--ds-fg-muted)]">{t('counts', { layers: p.layers.length, signs: signCount })}</span>
        )}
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
                      setEdit((e) => (e ? { ...e, draft: e.saved, past: [...e.past, e.draft], future: [], lastKind: null } : e))
                      setSave({ state: 'idle' })
                    }
                  }}
                >
                  {t('discard')}
                </button>
              )}
            </>
          )}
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
        <section className="flex-1 min-w-0 min-h-[50vh] lg:min-h-0 flex flex-col">
          {opened.editable && (
            <div
              className="px-2 py-1 border-b border-[var(--ds-border)] flex flex-nowrap items-center gap-1 text-sm overflow-hidden"
              role="toolbar"
              aria-label={t('tools')}
              data-testid="ge-toolbar"
            >
              {TOOLS.map(({ tool: x, key: k }) => (
                <button
                  key={x}
                  type="button"
                  aria-pressed={tool === x}
                  disabled={x !== 'select' && !active}
                  title={`${t(`tool.${x}`)} (${k.toUpperCase()})`}
                  className={`shrink-0 px-2 py-0.5 rounded border cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                    tool === x
                      ? 'bg-[var(--ds-primary)] text-white border-[var(--ds-primary)]'
                      : 'border-[var(--ds-border)] hover:bg-[var(--ds-surface)]'
                  }`}
                  onClick={() => setTool(x)}
                  data-testid={`ge-tool-${x}`}
                >
                  {t(`tool.${x}`)}
                </button>
              ))}
              <span className="mx-1 h-5 shrink-0 border-l border-[var(--ds-border)]" />
              <button
                type="button"
                className="shrink-0 px-2 py-0.5 rounded border border-[var(--ds-border)] hover:bg-[var(--ds-surface)] cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                disabled={!current?.past.length}
                title={t('undoShortcut')}
                onClick={undo}
                data-testid="ge-undo"
              >
                {t('undo')}
              </button>
              <button
                type="button"
                className="shrink-0 px-2 py-0.5 rounded border border-[var(--ds-border)] hover:bg-[var(--ds-surface)] cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                disabled={!current?.future.length}
                title={t('redoShortcut')}
                onClick={redo}
                data-testid="ge-redo"
              >
                {t('redo')}
              </button>
              {/* One line, cut short when narrow: a wrapping hint would resize the image under the pointer. */}
              {(() => {
                const hint = !active
                  ? t('hint.noLayer')
                  : tool === 'select'
                    ? t('hint.select')
                    : t(`hint.${tool}`, { name: active.name || active.id })
                return (
                  <span className="ml-2 flex-1 min-w-0 truncate text-xs text-[var(--ds-fg-muted)]" title={hint} data-testid="ge-tool-hint">
                    {hint}
                  </span>
                )
              })()}
            </div>
          )}
          <div className="flex-1 min-h-0">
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
              tool={active ? tool : 'select'}
              editable={!!opened.editable}
              onSelect={selectFromImage}
              onDraw={draw}
              onReshape={(id, shape) => change((d) => setShape(d, id, shape), null)}
              onImageError={() => setImage({ key: `${key}|${p.graphic}`, failed: true })}
            />
          ) : (
            <div className="h-full flex items-center justify-center text-sm text-[var(--ds-fg-muted)]">{t('loading')}</div>
          )}
          </div>
        </section>

        <aside className="lg:w-96 shrink-0 border-t lg:border-t-0 lg:border-l border-[var(--ds-border)] flex flex-col min-h-0 max-h-[50vh] lg:max-h-none">
          <div className="p-2 border-b border-[var(--ds-border)]">
            <div className="flex items-center gap-2 px-2 pb-1">
              <h2 className="text-sm font-bold flex-1">{t('layers')}</h2>
              {opened.editable && p.layers.length > 0 && (
                <button
                  type="button"
                  className="px-2 py-0.5 text-xs rounded border border-[var(--ds-border)] hover:bg-[var(--ds-surface)] cursor-pointer"
                  onClick={newLayer}
                  data-testid="ge-layer-add"
                >
                  {t('addLayer')}
                </button>
              )}
            </div>
            {p.layers.length === 0 ? (
              // First visit to a page: say what a layer is and offer the one next step.
              <div className="m-2 p-4 rounded-lg border border-dashed border-[var(--ds-border)] bg-[var(--ds-surface)] flex flex-col items-start gap-2 text-sm">
                <Layers aria-hidden className="w-6 h-6 text-[var(--ds-primary)]" />
                <p className="font-medium">{t('noLayers')}</p>
                {opened.editable && (
                  <>
                    <p className="text-[var(--ds-fg-muted)]">{t('noLayersHelp')}</p>
                    <button
                      type="button"
                      className={`${buttonClass} inline-flex items-center gap-1.5`}
                      onClick={newLayer}
                      data-testid="ge-layer-add"
                    >
                      <Plus aria-hidden className="w-4 h-4" />
                      {t('addLayer')}
                    </button>
                  </>
                )}
              </div>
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
            {opened.editable && active && (
              <LayerEditor
                key={active.id}
                layer={active}
                index={p.layers.indexOf(active)}
                count={p.layers.length}
                disabled={false}
                deleteBlock={layerDeleteBlock(p, active.id)}
                onChange={(patch) =>
                  // Typing into the name or colour field is one undo step; a tick of the box is its own.
                  change((d) => updateLayer(d, active.id, patch), 'unlisted' in patch ? null : `layer:${Object.keys(patch).join(',')}:${active.id}`)
                }
                onMove={(delta) => change((d) => moveLayer(d, active.id, delta), null)}
                onDelete={() => removeLayer(active.id)}
              />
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
              onChange={(patch: SignPatch) =>
                change((d) => updateSign(d, selected.id, patch), `${Object.keys(patch).join(',')}:${selected.id}`)
              }
              onMove={(delta) => change((d) => moveSign(d, selected.id, delta), null)}
              onDelete={removeSelected}
              layers={p.layers}
              layerId={selectedLayer.id}
              onMoveToLayer={moveSelectedToLayer}
            />
          )}
        </aside>
      </div>
    </main>
  )
}
