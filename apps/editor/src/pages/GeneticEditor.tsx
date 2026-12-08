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
import { ArrowLeft, Download, GripVertical, Layers, Plus } from 'lucide-react'
import { useSearchParams } from '@/src/navigation'
import { Link } from '@/src/i18n/navigation'
import { workflowStatusesOf, type EditorModeConfig } from '@/lib/editor-mode'
import { useSession, signIn } from '@/lib/session'
import { isReadOnly, useRepoAccess } from '@/lib/repo-access'
import { TrialBanner } from '@/components/TrialBanner'
import { TrialSaveDialog, trialSaveTitle } from '@/components/TrialSaveDialog'
import { DraftNotice } from '@/components/DraftNotice'
import { useSnackbar } from '@/contexts/SnackbarContext'
import { removeDraft, storeDraft, takeDraft, type SaveDraft } from '@/lib/save-draft'
import { StatusChangeLabel } from '@/components/books/StatusChangeLabel'
import { StatusHistoryButton } from '@/components/books/StatusHistoryButton'
import { useStatusLabels } from '@/lib/use-status-labels'
import { middleRankOf, statusStageOf } from '@/lib/workflow-statuses'
import { middleTone } from '@/components/books/status-tones'
import { BookStoreError, readPageText, repoImageObjectUrl, savePage } from '@/lib/book-store'
import { BookAssigneeSelect } from '@/components/editor/BookAssigneeSelect'
import { currentAssignee, setAssignmentChangeText, type Assignee, type AssignmentChange } from '@/lib/assignment-change'
import { geneticAdapter } from '@/lib/workflow/adapters'
import { geneticBookmark, geneticBookmarkTarget, pageNameOfPath } from '@/lib/workflow/bookmark-target'
import { writeBookmark } from '@/lib/bookmarks'
import {
  effectivePageStatus,
  openGePage,
  serializeGePage,
  type GeLayer,
  type GePage,
  type GePageStatus,
  type OpenedGePage,
} from '@/lib/ge-profile'
import {
  addLayer,
  addNoteToSigns,
  addSign,
  addTagsToSigns,
  deleteLayer,
  deleteSign,
  deleteSigns,
  hasChanges,
  idsOnPage,
  layerDeleteBlock,
  moveLayer,
  moveSign,
  moveSignsToIndex,
  moveSignsToLayer,
  moveSignToIndex,
  moveSignToLayer,
  newLayerId,
  nextLayerColor,
  parseTags,
  setPageStatus,
  setShape,
  updateLayer,
  updateSign,
  type SignPatch,
} from '@/lib/ge-edit'
import { LayerEditor } from '@/components/genetic/LayerEditor'
import { LinesPanel } from '@/components/genetic/LinesPanel'
import { SignEditor } from '@/components/genetic/SignEditor'
import { PaneSplitter, usePaneHeight } from '@/components/genetic/PaneSplitter'
import { isAbsoluteUrl, layerColor, layerOfSign } from '@/lib/ge-view'
import { TOUCH_TARGET } from '@/lib/ge-touch'
import { GeViewer, type FocusRequest, type GeTool } from '@/components/genetic/GeViewer'
import type { GeShape } from '@/lib/ge-profile'
import { newSignId, type Point } from '@/lib/ge-shape'
import {
  addLine,
  addWordToLine,
  applyProposedLines,
  deleteLine,
  detectLineOverlaps,
  findCandidateSignsForBaseline,
  lineOfSign,
  moveLine,
  moveWordInLine,
  newLineId,
  proposeBaselines,
  removeWordFromLine,
  renumberLines,
  setPageFontSize,
  toggleWordInLine,
  updateLine,
  updateLineWord,
  type ProposedLine,
} from '@/lib/ge-lines'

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
  { tool: 'pan', key: 'h' },
  { tool: 'rect', key: 'r' },
  { tool: 'polygon', key: 'p' },
  { tool: 'polyline', key: 'l' },
  { tool: 'baseline', key: 'b' },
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
  const statuses = workflowStatusesOf(config)
  const statusLabels = useStatusLabels(statuses)
  const searchParams = useSearchParams()
  const { status, data: session } = useSession()
  const login = session?.user.login
  const owner = searchParams.get('gh_owner') ?? ''
  const repo = searchParams.get('gh_repo') ?? ''
  const path = searchParams.get('gh_path') ?? ''
  const branch = (searchParams.get('gh_branch') || searchParams.get('branch') || '').trim() || undefined
  // Page files are <book>/<page>.xml (docs/plans/editor-modes.md).
  const book = path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : ''
  const key = `${owner}/${repo}@${branch ?? ''}/${path}`
  // Trial mode (docs/plans/public-trial.md, C): edit in the page, never commit.
  const tTrial = useTranslations('Trial')
  const repoAccess = useRepoAccess(owner, repo)
  // Signed out is always trial mode, without waiting for the access check.
  const readOnly = status === 'unauthenticated' || isReadOnly(repoAccess)
  const { showSnackbar } = useSnackbar()
  // Trial mode: Save opens a dialog instead of committing (components/TrialSaveDialog.tsx).
  const [trialDialog, setTrialDialog] = useState(false)
  const [staleDraft, setStaleDraft] = useState<SaveDraft | null>(null)

  const [load, setLoad] = useState<Load | null>(null)
  const [edit, setEdit] = useState<Edit | null>(null)
  const [save, setSave] = useState<SaveState>({ state: 'idle' })
  const [attempt, setAttempt] = useState(0)
  const [image, setImage] = useState<{ key: string; url?: string; failed?: boolean } | null>(null)
  const [visible, setVisible] = useState<Set<string>>(new Set())
  const [activeLayer, setActiveLayer] = useState<string | null>(null)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [selectedLineId, setSelectedLineId] = useState<string | null>(null)
  const [sideTab, setSideTab] = useState<'layers' | 'lines'>('layers')
  const [typeset, setTypeset] = useState(false)
  const [overlayOpacity, setOverlayOpacity] = useState(1)
  const [checkedIds, setCheckedIds] = useState<Set<string>>(new Set())
  const [batchTagInput, setBatchTagInput] = useState('')
  const [batchNoteInput, setBatchNoteInput] = useState('')
  const [batchIndexInput, setBatchIndexInput] = useState('')
  const [batchTargetLayer, setBatchTargetLayer] = useState('')
  const [dragSignId, setDragSignId] = useState<string | null>(null)
  const dragSignIdRef = useRef<string | null>(null)
  const [dropTargetIndex, setDropTargetIndex] = useState<number | null>(null)
  const [proposedLines, setProposedLines] = useState<ProposedLine[]>([])
  const [hoverId, setHoverId] = useState<string | null>(null)
  const [focus, setFocus] = useState<FocusRequest | null>(null)
  const [tool, setTool] = useState<GeTool>('select')
  // While on, a tap on a sign in the image toggles it in the selected line (touch alternative to Shift+click).
  const [lineToggle, setLineToggle] = useState(false)
  // Ends with another tool or with no selected line.
  useEffect(() => {
    setLineToggle(false)
  }, [tool, selectedLineId])
  const listRef = useRef<HTMLOListElement>(null)
  // The boxes of the side panel: their heights can be changed by dragging the bars between them.
  const asideRef = useRef<HTMLElement>(null)
  const layersBoxRef = useRef<HTMLDivElement>(null)
  const signEditorRef = useRef<HTMLFormElement>(null)
  const [layersBoxHeight, setLayersBoxHeight] = usePaneHeight('layers')
  const [signEditorHeight, setSignEditorHeight] = usePaneHeight('sign-editor')

  useEffect(() => {
    // Signed out, public repositories are read straight from GitHub (docs/plans/public-trial.md, B).
    if (status === 'loading' || !owner || !repo || !path) return
    let cancelled = false
    setLoad({ key, state: 'loading' })
    readPageText(owner, repo, path, undefined, branch).then(
      (xml) => {
        if (cancelled) return
        if (xml === null) return setLoad({ key, state: 'error', message: t('notFound', { path }) })
        const opened = openGePage(xml)
        if (!opened.ok) return setLoad({ key, state: 'error', message: t('notProfile', { reason: opened.error }) })
        setLoad({ key, state: 'ready', opened })
        // Edits kept across sign-in (lib/save-draft.ts): restored only if the file is still the one they started from.
        let draft = opened.page
        const taken = takeDraft({ owner, repo, branch, path }, { text: xml })
        setStaleDraft(taken.status === 'stale' ? taken.draft : null)
        if (taken.status === 'restore' && taken.draft.editor === 'genetic') {
          const restored = openGePage(taken.draft.xml)
          if (restored.ok && opened.editable) {
            draft = restored.page
            showSnackbar(tTrial('draftRestored'), 'info', 10000)
          }
        }
        setEdit({ key, baseText: xml, saved: opened.page, draft, past: [], future: [], lastKind: null })
        setSave({ state: 'idle' })
        const listed = opened.page.layers.filter((l) => !l.unlisted)
        setVisible(new Set(listed.map((l) => l.id)))
        setActiveLayer(listed[0]?.id ?? opened.page.layers[0]?.id ?? null)
        setSelectedId(null)
        setSelectedLineId(opened.page.lines?.[0]?.id ?? null)
        setTypeset(false)
        setCheckedIds(new Set())
        setBatchTagInput('')
        setProposedLines([])
      },
      (e) => !cancelled && setLoad({ key, state: 'error', message: errorText(e, te) }),
    )
    return () => {
      cancelled = true
    }
  }, [status, owner, repo, path, branch, key, attempt, t, te, tTrial, showSnackbar])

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
    if (readOnly) {
      setTrialDialog(true)
      return
    }
    setSave({ state: 'saving' })
    try {
      const result = await savePage(owner, repo, path, { expected: current.baseText, page: current.draft, branch, login })
      // Keep edits made while the save was running: only the saved part becomes the base.
      setEdit((e) =>
        e && e.key === current.key
          ? {
              ...e,
              baseText: result.text,
              saved: result.page,
              draft:
                e.draft === current.draft
                  ? result.page
                  : { ...e.draft, updated: result.page.updated, updatedBy: result.page.updatedBy, statusChanges: result.page.statusChanges },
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
  }, [current, editable, dirty, readOnly, save.state, owner, repo, path, branch, login, te])

  // Where this person stopped in the book (docs/plans/workflow-status.md (d)): the canvas = the page name, in this browser only.
  useEffect(() => {
    if (!book || !owner || !repo || load?.key !== key || load.state !== 'ready') return
    writeBookmark(geneticBookmarkTarget(owner, repo, branch, book), geneticBookmark(pageNameOfPath(path)))
  }, [book, owner, repo, branch, path, key, load])

  /**
   * Assign this page (docs/plans/workflow-status.md, Stage 5a): one commit of the page file's `revisionDesc` line, made
   * at the branch head, independent of the text being edited. The edit keeps the file as it now is on GitHub as its
   * base (so the next save is not refused) and the new change in the draft, the saved copy and the undo lists.
   */
  const assignPage = useCallback(
    async (assignee: Assignee | null) => {
      if (!current || !login) throw new Error('not signed in')
      const written = await geneticAdapter({ owner, repo, branch }).assign([path], assignee, { login })
      const change: AssignmentChange | undefined = written[path]
      if (!change) return
      const put = (pg: GePage): GePage => ({ ...pg, assignmentChanges: [change, ...(pg.assignmentChanges ?? [])] })
      // The base moves on only when GitHub holds the opened text plus exactly this line; otherwise the next save reports the change.
      let baseText = current.baseText
      try {
        const expectedText = setAssignmentChangeText(current.baseText, change, new DOMParser())
        if ((await readPageText(owner, repo, path, undefined, branch)) === expectedText) baseText = expectedText
      } catch {
        // keep the old base
      }
      setEdit((e) =>
        e && e.key === current.key
          ? { ...e, baseText, saved: put(e.saved), draft: put(e.draft), past: e.past.map(put), future: e.future.map(put) }
          : e,
      )
    },
    [current, login, owner, repo, branch, path],
  )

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
      if (!e.metaKey && !e.ctrlKey && !e.altKey && k === 't') {
        setTypeset((v) => !v)
        return
      }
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
        else if (k === 'escape') {
          setTool('select')
          setLineToggle(false)
        }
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
    repoImageObjectUrl(owner, repo, book ? `${book}/${graphic}` : graphic, branch).then(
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
  }, [owner, repo, book, branch, key, graphic])

  const active = useMemo(() => page?.layers.find((l) => l.id === activeLayer) ?? null, [page, activeLayer])
  const editableRef = useRef(false)
  editableRef.current = !!editable
  const selectedRef = useRef<string | null>(null)
  selectedRef.current = selectedId

  // Insert a new shape right after the currently selected sign when it is in
  // the active layer; otherwise append to the end of the active layer.
  const draw = (shape: GeShape) => {
    if (!activeLayer || !current) return
    const id = newSignId(idsOnPage(current.draft))
    change((d) => addSign(d, activeLayer, shape, id, selectedId), null)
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

  const drawBaseline = (baseline: [Point, Point]) => {
    if (!current) return
    const d = current.draft
    const id = newLineId(idsOnPage(d))
    const candidates = findCandidateSignsForBaseline(d, visible, baseline[0][0], baseline[1][0], baseline[0][1])
    change((x) => addLine(x, id, baseline, candidates), null)
    setSelectedLineId(id)
    setSideTab('lines')
  }
  const removeLine = (id: string) => {
    if (!current) return
    const lines = current.draft.lines ?? []
    const i = lines.findIndex((l) => l.id === id)
    change((d) => deleteLine(d, id), null)
    const neighbour = lines[i + 1] ?? lines[i - 1]
    setSelectedLineId(neighbour && neighbour.id !== id ? neighbour.id : null)
  }
  const selectLine = (id: string | null) => {
    setSelectedLineId(id)
    if (id) setSideTab('lines')
  }
  const downloadCurrentXml = () => {
    if (!page) return
    downloadXmlText(serializeGePage(page))
  }
  const downloadXmlText = (xml: string) => {
    const blob = new Blob([xml], { type: 'application/xml;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    const baseName = (path.split('/').pop() || `${page?.idno || 'page'}.xml`).replace(/[^\w.-]+/g, '_')
    a.href = url
    a.download = baseName.endsWith('.xml') ? baseName : `${baseName}.xml`
    a.click()
    URL.revokeObjectURL(url)
  }

  // Always clear checked selection when switching active layer (prevents cross-layer stale selection).
  useEffect(() => {
    setCheckedIds(new Set())
  }, [activeLayer])

  const overlaps = useMemo(() => {
    const set = new Set<string>()
    if (!page?.lines) return set
    for (const ln of page.lines) {
      for (const sid of detectLineOverlaps(page, ln)) set.add(sid)
    }
    return set
  }, [page])

  // A sign picked on the image: show its layer's list and scroll to it.
  const selectFromImage = (id: string | null) => {
    setSelectedId(id)
    if (!id || !page) return
    const layer = layerOfSign(page, id)
    if (layer) setActiveLayer(layer.id)
    const line = lineOfSign(page, id)
    if (line && sideTab === 'lines') setSelectedLineId(line.id)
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
  const booksBackUrl = () => {
    const q = new URLSearchParams({ owner, repo, book })
    if (branch) q.set('branch', branch)
    return `/books?${q.toString()}`
  }
  const githubBackUrl = () => {
    if (!owner || !repo) return '/github'
    const q = new URLSearchParams({ owner, repo })
    if (branch) q.set('branch', branch)
    return `/github?${q.toString()}`
  }
  const backLink = book ? (
    <Link
      href={booksBackUrl()}
      className="text-[var(--ds-primary)] underline"
      onClick={confirmLeave}
    >
      {tm('backToBook')}
    </Link>
  ) : (
    <Link href={githubBackUrl()} className="text-[var(--ds-primary)] underline" onClick={confirmLeave}>
      {tm('backToGitHub')}
    </Link>
  )

  const headerBackLink = (
    <Link
      href={book ? booksBackUrl() : githubBackUrl()}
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
  if (status === 'loading' || !load || load.key !== key || load.state === 'loading') {
    return <Centered>{t('loading')}</Centered>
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
  const listedSignCount = p.layers.filter((l) => !l.unlisted).reduce((n, l) => n + l.signs.length, 0)
  // The status list of the `.tei-editor.json` that decided this mode; the inference from signs needs the default list.
  const pageStatus = effectivePageStatus(p.status, listedSignCount, statuses)
  const stage = statusStageOf(statuses, pageStatus)
  const statusDotClass =
    stage === 'last'
      ? 'bg-emerald-500'
      : stage === 'middle'
        ? middleTone(middleRankOf(statuses, pageStatus)).dot
        : 'bg-neutral-400'
  const statusLabel = statusLabels.label

  return (
    <main data-editor-mode="genetic" className="h-screen flex flex-col bg-[var(--ds-bg)]">
      <header className="px-3 py-2 border-b border-[var(--ds-border)] flex flex-wrap items-center gap-x-4 gap-y-1">
        {headerBackLink}
        {/* The repository path is for the curious; it stays in the tooltip. */}
        <h1
          className="text-base font-bold truncate min-w-0"
          title={`${owner}/${repo}${branch ? `@${branch}` : ''}/${path}${config.profile ? ` (${config.profile})` : ''}`}
        >
          {p.title || path}
        </h1>
        {branch && (
          <span
            className="inline-flex items-center px-2 py-0.5 text-xs font-mono rounded-full border border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-700 dark:bg-amber-950/60 dark:text-amber-300 shrink-0"
            data-testid="ge-branch-badge"
          >
            {branch}
          </span>
        )}
        {(p.layers.length > 0 || signCount > 0) && (
          <span className="text-xs text-[var(--ds-fg-muted)]">{t('counts', { layers: p.layers.length, signs: signCount })}</span>
        )}
        <span className="ml-auto flex items-center gap-3 text-sm">
          {config.assignment === true && (
            <BookAssigneeSelect
              owner={owner}
              repo={repo}
              current={currentAssignee(p.assignmentChanges ?? [])}
              onChange={assignPage}
              disabledReason={readOnly || !opened.editable ? tTrial('saveDisabled') : undefined}
            />
          )}
          {opened.editable ? (
            <label className="inline-flex items-center gap-1.5 text-xs">
              <span className={`w-2 h-2 rounded-full shrink-0 ${statusDotClass}`} aria-hidden />
              <span className="sr-only">{t('pageStatusLabel')}</span>
              <select
                value={pageStatus ?? ''}
                onChange={(e) => change((pg) => setPageStatus(pg, e.target.value as GePageStatus), 'status')}
                className="px-2 py-1 text-xs rounded border border-[var(--ds-border)] bg-[var(--ds-bg)] text-[var(--ds-fg)] cursor-pointer"
                aria-label={t('pageStatusLabel')}
                data-testid="ge-page-status"
              >
                {/* Not set, or a value that is not in the list: shown, never written unless another is chosen. */}
                {(stage === 'unset' || stage === 'unknown') && (
                  <option value={pageStatus ?? ''} disabled>
                    {statusLabel(pageStatus)}
                  </option>
                )}
                {statuses.map((s) => (
                  <option key={s.id} value={s.id}>
                    {statusLabel(s.id)}
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <span
              className="inline-flex items-center gap-1.5 px-2 py-0.5 text-xs rounded-full border border-[var(--ds-border)] text-[var(--ds-fg-muted)]"
              data-testid="ge-page-status"
            >
              <span className={`w-2 h-2 rounded-full shrink-0 ${statusDotClass}`} aria-hidden />
              {statusLabel(pageStatus)}
            </span>
          )}
          {p.statusChanges?.[0] && (
            <StatusChangeLabel by={p.statusChanges[0].by ?? p.statusChanges[0].who} at={p.statusChanges[0].when} className="max-w-40" />
          )}
          <StatusHistoryButton changes={p.statusChanges ?? []} statuses={statuses} />
          <button
            type="button"
            className="inline-flex items-center gap-1 px-2 py-1 text-xs rounded border border-[var(--ds-border)] hover:bg-[var(--ds-surface)] cursor-pointer"
            onClick={downloadCurrentXml}
            title={t('downloadXmlTitle')}
            data-testid="ge-download-xml"
          >
            <Download aria-hidden className="w-3.5 h-3.5" />
            {t('downloadXml')}
          </button>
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
                title={readOnly ? trialSaveTitle(tTrial, !!session) : t('saveShortcut')}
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
      <TrialBanner owner={owner} repo={repo} access={repoAccess} />
      {staleDraft && (
        <DraftNotice
          onDownload={() => downloadXmlText(staleDraft.xml)}
          onDismiss={() => {
            removeDraft({ owner, repo, branch, path })
            setStaleDraft(null)
          }}
        />
      )}
      <TrialSaveDialog
        open={trialDialog}
        onOpenChange={setTrialDialog}
        owner={owner}
        repo={repo}
        access={repoAccess}
        signedIn={!!session}
        onSignIn={() => {
          if (current) storeDraft({ owner, repo, branch, path }, { xml: serializeGePage(current.draft), baseText: current.baseText, editor: 'genetic' })
          signIn('github')
        }}
        onDownload={downloadCurrentXml}
      />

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
          {(opened.editable || (p.lines && p.lines.length > 0)) && (
            <div
              className="px-2 py-1 border-b border-[var(--ds-border)] flex flex-nowrap [@media(pointer:coarse)]:flex-wrap items-center gap-1 text-sm overflow-hidden"
              role="toolbar"
              aria-label={t('tools')}
              data-testid="ge-toolbar"
            >
              {opened.editable && (
                <>
                  {TOOLS.map(({ tool: x, key: k }) => (
                    <button
                      key={x}
                      type="button"
                      aria-pressed={tool === x}
                      disabled={x !== 'select' && x !== 'pan' && x !== 'baseline' && !active}
                      title={`${t(`tool.${x}`)} (${k.toUpperCase()})`}
                      className={`shrink-0 px-2 py-0.5 rounded border cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${TOUCH_TARGET} ${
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
                </>
              )}
              <button
                type="button"
                aria-pressed={typeset}
                title={t('typesetShortcut')}
                className={`shrink-0 px-2 py-0.5 rounded border cursor-pointer ${TOUCH_TARGET} ${
                  typeset
                    ? 'bg-teal-700 text-white border-teal-700'
                    : 'border-[var(--ds-border)] hover:bg-[var(--ds-surface)]'
                }`}
                onClick={() => setTypeset((v) => !v)}
                data-testid="ge-toggle-typeset"
              >
                {t('typeset')}
              </button>
              <label
                className="shrink-0 flex items-center gap-1 text-xs text-[var(--ds-fg-muted)] px-1"
                title={t('overlayOpacity')}
              >
                <span className="hidden xl:inline">{t('overlayOpacity')}</span>
                <input
                  type="range"
                  min={10}
                  max={100}
                  step={5}
                  value={Math.round(overlayOpacity * 100)}
                  onChange={(e) => setOverlayOpacity(Number(e.target.value) / 100)}
                  className="w-14 h-4 accent-[var(--ds-primary)] cursor-pointer"
                  aria-label={t('overlayOpacity')}
                  data-testid="ge-opacity-slider"
                />
              </label>
              {opened.editable && (
                <>
                  <span className="mx-1 h-5 shrink-0 border-l border-[var(--ds-border)]" />
                  <button
                    type="button"
                    className={`shrink-0 px-2 py-0.5 rounded border border-[var(--ds-border)] hover:bg-[var(--ds-surface)] cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${TOUCH_TARGET}`}
                    disabled={!current?.past.length}
                    title={t('undoShortcut')}
                    onClick={undo}
                    data-testid="ge-undo"
                  >
                    {t('undo')}
                  </button>
                  <button
                    type="button"
                    className={`shrink-0 px-2 py-0.5 rounded border border-[var(--ds-border)] hover:bg-[var(--ds-surface)] cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${TOUCH_TARGET}`}
                    disabled={!current?.future.length}
                    title={t('redoShortcut')}
                    onClick={redo}
                    data-testid="ge-redo"
                  >
                    {t('redo')}
                  </button>
                  {/* One line, cut short when narrow: a wrapping hint would resize the image under the pointer. */}
                  {(() => {
                    const hint =
                      lineToggle && selectedLineId
                        ? t('lineToggleModeHint')
                        : tool === 'pan'
                        ? t('hint.pan')
                        : tool === 'baseline'
                        ? t('hint.baseline')
                        : !active
                          ? t('hint.noLayer')
                          : tool === 'select'
                            ? typeset
                              ? t('hint.selectTypeset')
                              : t('hint.select')
                            : t(`hint.${tool}`, { name: active.name || active.id })
                    return (
                      <span className="ml-2 flex-1 min-w-0 truncate text-xs text-[var(--ds-fg-muted)]" title={hint} data-testid="ge-tool-hint">
                        {hint}
                      </span>
                    )
                  })()}
                </>
              )}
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
              selectedLineId={selectedLineId}
              hoverId={hoverId}
              focus={focus}
              tool={tool === 'baseline' || tool === 'pan' ? tool : active ? tool : 'select'}
              editable={!!opened.editable}
              typeset={typeset}
              lineToggleMode={lineToggle && !!selectedLineId}
              overlayOpacity={overlayOpacity}
              proposedLines={proposedLines}
              overlaps={overlaps}
              onSelect={selectFromImage}
              onSelectLine={selectLine}
              onToggleSignInLine={(signId) => {
                if (selectedLineId) change((d) => toggleWordInLine(d, selectedLineId, signId), null)
              }}
              onDraw={draw}
              onDrawBaseline={drawBaseline}
              onMoveBaseline={(lineId, baseline) => change((d) => updateLine(d, lineId, { baseline }), null)}
              onMoveTypesetWord={(lineId, signId, ulx) => change((d) => updateLineWord(d, lineId, signId, { ulx }), null)}
              onReshape={(id, shape) => change((d) => setShape(d, id, shape), null)}
              onImageError={() => setImage({ key: `${key}|${p.graphic}`, failed: true })}
            />
          ) : (
            <div className="h-full flex items-center justify-center text-sm text-[var(--ds-fg-muted)]">{t('loading')}</div>
          )}
          </div>
        </section>

        <aside ref={asideRef} className="lg:w-96 shrink-0 border-t lg:border-t-0 lg:border-l border-[var(--ds-border)] flex flex-col min-h-0 max-h-[50vh] lg:max-h-none">
          <div className="flex border-b border-[var(--ds-border)] text-sm shrink-0" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={sideTab === 'layers'}
              className={`flex-1 py-1.5 px-3 text-center cursor-pointer border-b-2 ${
                sideTab === 'layers'
                  ? 'border-[var(--ds-primary)] font-semibold text-[var(--ds-fg)]'
                  : 'border-transparent text-[var(--ds-fg-muted)] hover:text-[var(--ds-fg)]'
              }`}
              onClick={() => setSideTab('layers')}
              data-testid="ge-tab-layers"
            >
              {t('tabLayers')} ({p.layers.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={sideTab === 'lines'}
              className={`flex-1 py-1.5 px-3 text-center cursor-pointer border-b-2 ${
                sideTab === 'lines'
                  ? 'border-teal-600 font-semibold text-[var(--ds-fg)]'
                  : 'border-transparent text-[var(--ds-fg-muted)] hover:text-[var(--ds-fg)]'
              }`}
              onClick={() => setSideTab('lines')}
              data-testid="ge-tab-lines"
            >
              {t('tabLines')} ({p.lines?.length ?? 0})
            </button>
          </div>

          {sideTab === 'lines' ? (
            <LinesPanel
              page={p}
              editable={!!opened.editable}
              selectedLineId={selectedLineId}
              selectedSign={selected}
              overlaps={overlaps}
              proposedLines={proposedLines}
              onSelectLine={setSelectedLineId}
              onSelectSign={(id) => {
                setSelectedId(id)
                setFocus((f) => ({ id, n: (f?.n ?? 0) + 1 }))
                const layer = layerOfSign(p, id)
                if (layer) {
                  setActiveLayer(layer.id)
                  if (!visible.has(layer.id)) setVisible((v) => new Set(v).add(layer.id))
                }
              }}
              onStartBaselineTool={() => setTool('baseline')}
              lineToggleMode={lineToggle}
              onToggleLineMode={() => setLineToggle((v) => !v)}
              onProposeLines={() => setProposedLines(proposeBaselines(p, visible))}
              onAcceptAllProposed={() => {
                const props = proposedLines
                if (props.length === 0) return
                change((d) => applyProposedLines(d, props), null)
                setProposedLines([])
              }}
              onAcceptProposed={(idx) => {
                const prop = proposedLines[idx]
                if (!prop || !current) return
                const id = newLineId(idsOnPage(current.draft))
                change((d) => addLine(d, id, prop.baseline, prop.wordSignIds), null)
                setSelectedLineId(id)
                setProposedLines((prev) => prev.filter((_, i) => i !== idx))
              }}
              onCancelProposed={() => setProposedLines([])}
              onPageFontSize={(size) => change((d) => setPageFontSize(d, size), 'pageFontSize')}
              onRenumber={() => change((d) => renumberLines(d), null)}
              onUpdateLine={(lineId, patch) =>
                change((d) => updateLine(d, lineId, patch), `line:${Object.keys(patch).join(',')}:${lineId}`)
              }
              onMoveLine={(lineId, delta) => change((d) => moveLine(d, lineId, delta), null)}
              onDeleteLine={removeLine}
              onAddWord={(lineId, signId) => change((d) => addWordToLine(d, lineId, signId), null)}
              onRemoveWord={(lineId, signId) => change((d) => removeWordFromLine(d, lineId, signId), null)}
              onMoveWord={(lineId, signId, delta) => change((d) => moveWordInLine(d, lineId, signId, delta), null)}
              onUpdateWord={(lineId, signId, patch) =>
                change((d) => updateLineWord(d, lineId, signId, patch), `word:${Object.keys(patch).join(',')}:${lineId}:${signId}`)
              }
            />
          ) : (
            <>
              <div
                ref={layersBoxRef}
                className={`p-2 border-b border-[var(--ds-border)] shrink-0 overflow-y-auto ${layersBoxHeight == null ? 'max-h-[36%]' : ''}`}
                style={layersBoxHeight == null ? undefined : { height: layersBoxHeight }}
                data-testid="ge-layers-box"
              >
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
            <PaneSplitter
              target={layersBoxRef}
              container={asideRef}
              edge="above"
              label={t('resizePane')}
              onResize={setLayersBoxHeight}
              testId="ge-split-layers"
            />
          )}

          {active && (
            <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
              <div className="flex items-center gap-2 px-4 py-2">
                <h2 className="text-sm font-bold flex-1 truncate">{t('signsOf', { name: active.name || active.id })}</h2>
                {opened.editable && active.signs.length > 0 && (
                  <button
                    type="button"
                    className="px-2 py-0.5 text-xs rounded border border-[var(--ds-border)] hover:bg-[var(--ds-surface)] cursor-pointer shrink-0"
                    onClick={() => {
                      const allChecked = active.signs.every((s) => checkedIds.has(s.id))
                      setCheckedIds(allChecked ? new Set() : new Set(active.signs.map((s) => s.id)))
                    }}
                    data-testid="ge-signs-select-all"
                  >
                    {active.signs.every((s) => checkedIds.has(s.id)) ? t('clearChecked') : t('selectAllSigns')}
                  </button>
                )}
              </div>
              {opened.editable && checkedIds.size > 0 && (() => {
                const otherLayers = p.layers.filter((l) => l.id !== active.id)
                const targetId = otherLayers.some((l) => l.id === batchTargetLayer) ? batchTargetLayer : (otherLayers[0]?.id ?? '')
                return (
                  <div
                    className="mx-2 mb-2 p-2 rounded border border-[var(--ds-border)] bg-[var(--ds-surface)] flex flex-col gap-1.5 text-xs"
                    data-testid="ge-batch-bar"
                  >
                    <div className="flex items-center gap-2">
                      <span className="font-medium flex-1">{t('checkedCount', { count: checkedIds.size })}</span>
                      <button
                        type="button"
                        className="px-1.5 py-0.5 rounded border border-[var(--ds-border)] hover:bg-[var(--ds-bg)] cursor-pointer"
                        onClick={() => setCheckedIds(new Set())}
                      >
                        {t('clearChecked')}
                      </button>
                      <button
                        type="button"
                        className="px-1.5 py-0.5 rounded border border-[var(--ds-border)] text-red-700 dark:text-red-400 hover:bg-[var(--ds-bg)] cursor-pointer"
                        onClick={() => {
                          const ids = new Set(checkedIds)
                          change((d) => deleteSigns(d, ids), null)
                          if (selectedId && ids.has(selectedId)) setSelectedId(null)
                          setCheckedIds(new Set())
                        }}
                        data-testid="ge-batch-delete"
                      >
                        {t('batchDelete')}
                      </button>
                    </div>
                    {otherLayers.length > 0 && (
                      <div className="flex items-center gap-1.5">
                        <select
                          className="flex-1 min-w-0 rounded border border-[var(--ds-border)] bg-[var(--ds-bg)] px-1.5 py-0.5 text-xs"
                          value={targetId}
                          aria-label={t('batchMoveToLayer')}
                          onChange={(e) => setBatchTargetLayer(e.target.value)}
                          data-testid="ge-batch-layer-select"
                        >
                          {otherLayers.map((l) => (
                            <option key={l.id} value={l.id}>
                              {l.name || l.id}
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          className="px-2 py-0.5 rounded bg-[var(--ds-primary)] text-white hover:bg-[var(--ds-primary-hover)] cursor-pointer shrink-0"
                          onClick={() => {
                            if (!targetId) return
                            const ids = new Set(checkedIds)
                            change((d) => moveSignsToLayer(d, ids, targetId), null)
                            setCheckedIds(new Set())
                          }}
                          data-testid="ge-batch-move"
                        >
                          {t('batchMove')}
                        </button>
                      </div>
                    )}
                    <div className="flex items-center gap-1.5">
                      <input
                        type="number"
                        min={1}
                        max={Math.max(1, active.signs.length)}
                        className="flex-1 min-w-0 rounded border border-[var(--ds-border)] bg-[var(--ds-bg)] px-1.5 py-0.5 text-xs tabular-nums"
                        value={batchIndexInput}
                        placeholder={t('batchMoveToIndex', { max: active.signs.length })}
                        aria-label={t('batchMoveToIndex', { max: active.signs.length })}
                        onChange={(e) => setBatchIndexInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault()
                            const parsed = Number.parseInt(batchIndexInput.trim(), 10)
                            if (!Number.isFinite(parsed)) return
                            const ids = new Set(checkedIds)
                            change((d) => moveSignsToIndex(d, active.id, ids, parsed - 1), null)
                            setBatchIndexInput('')
                            setCheckedIds(new Set())
                          }
                        }}
                        data-testid="ge-batch-index-input"
                      />
                      <button
                        type="button"
                        className="px-2 py-0.5 rounded border border-[var(--ds-border)] hover:bg-[var(--ds-bg)] cursor-pointer shrink-0 disabled:opacity-40"
                        disabled={!Number.isFinite(Number.parseInt(batchIndexInput.trim(), 10))}
                        onClick={() => {
                          const parsed = Number.parseInt(batchIndexInput.trim(), 10)
                          if (!Number.isFinite(parsed)) return
                          const ids = new Set(checkedIds)
                          change((d) => moveSignsToIndex(d, active.id, ids, parsed - 1), null)
                          setBatchIndexInput('')
                          setCheckedIds(new Set())
                        }}
                        data-testid="ge-batch-index-apply"
                      >
                        {t('batchMove')}
                      </button>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <input
                        className="flex-1 min-w-0 rounded border border-[var(--ds-border)] bg-[var(--ds-bg)] px-1.5 py-0.5 text-xs"
                        value={batchTagInput}
                        placeholder={t('batchAddTags')}
                        aria-label={t('batchAddTags')}
                        onChange={(e) => setBatchTagInput(e.target.value)}
                        data-testid="ge-batch-tag-input"
                      />
                      <button
                        type="button"
                        className="px-2 py-0.5 rounded border border-[var(--ds-border)] hover:bg-[var(--ds-bg)] cursor-pointer shrink-0 disabled:opacity-40"
                        disabled={parseTags(batchTagInput).length === 0}
                        onClick={() => {
                          const tags = parseTags(batchTagInput)
                          if (tags.length === 0) return
                          const ids = new Set(checkedIds)
                          change((d) => addTagsToSigns(d, ids, tags), null)
                          setBatchTagInput('')
                          setCheckedIds(new Set())
                        }}
                        data-testid="ge-batch-tag-apply"
                      >
                        {t('batchApply')}
                      </button>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <input
                        className="flex-1 min-w-0 rounded border border-[var(--ds-border)] bg-[var(--ds-bg)] px-1.5 py-0.5 text-xs"
                        value={batchNoteInput}
                        placeholder={t('batchAddNote')}
                        aria-label={t('batchAddNote')}
                        onChange={(e) => setBatchNoteInput(e.target.value)}
                        data-testid="ge-batch-note-input"
                      />
                      <button
                        type="button"
                        className="px-2 py-0.5 rounded border border-[var(--ds-border)] hover:bg-[var(--ds-bg)] cursor-pointer shrink-0 disabled:opacity-40"
                        disabled={!batchNoteInput.trim()}
                        onClick={() => {
                          const note = batchNoteInput.trim()
                          if (!note) return
                          const ids = new Set(checkedIds)
                          change((d) => addNoteToSigns(d, ids, note), null)
                          setBatchNoteInput('')
                          setCheckedIds(new Set())
                        }}
                        data-testid="ge-batch-note-apply"
                      >
                        {t('batchApply')}
                      </button>
                    </div>
                  </div>
                )
              })()}
              {active.signs.length === 0 ? (
                <p className="text-sm text-[var(--ds-fg-muted)] px-4">{t('noSigns')}</p>
              ) : (
                <ol ref={listRef} className="flex-1 min-h-0 overflow-y-auto text-sm px-2 pb-2" data-testid="ge-signs">
                  {active.signs.map((s, i) => (
                    <li
                      key={s.id}
                      data-sign={s.id}
                      draggable={opened.editable}
                      onDragStart={(e) => {
                        if (!opened.editable) return
                        dragSignIdRef.current = s.id
                        setDragSignId(s.id)
                        e.dataTransfer.effectAllowed = 'move'
                        e.dataTransfer.setData('text/plain', s.id)
                      }}
                      onDragOver={(e) => {
                        const activeDrag = dragSignIdRef.current || dragSignId
                        if (!opened.editable || !activeDrag) return
                        e.preventDefault()
                        e.dataTransfer.dropEffect = 'move'
                        if (dropTargetIndex !== i) setDropTargetIndex(i)
                      }}
                      onDrop={(e) => {
                        const activeDrag = dragSignIdRef.current || dragSignId || e.dataTransfer.getData('text/plain')
                        if (!opened.editable || !activeDrag) return
                        e.preventDefault()
                        if (checkedIds.has(activeDrag) && checkedIds.size > 1) {
                          // Compute target position in the remaining list before index i
                          const ids = new Set(checkedIds)
                          const beforeCount = active.signs.slice(0, i).filter((x) => !ids.has(x.id)).length
                          change((d) => moveSignsToIndex(d, active.id, ids, beforeCount), null)
                          setCheckedIds(new Set())
                        } else if (activeDrag !== s.id) {
                          change((d) => moveSignToIndex(d, activeDrag, i), null)
                        }
                        dragSignIdRef.current = null
                        setDragSignId(null)
                        setDropTargetIndex(null)
                      }}
                      onDragEnd={() => {
                        dragSignIdRef.current = null
                        setDragSignId(null)
                        setDropTargetIndex(null)
                      }}
                      className={`flex items-start gap-1 rounded ${
                        dropTargetIndex === i && dragSignId && dragSignId !== s.id ? 'border-t-2 border-[var(--ds-primary)]' : ''
                      } ${dragSignId === s.id ? 'opacity-50' : ''}`}
                    >
                      {opened.editable && (
                        <>
                          <span
                            className="mt-1.5 text-[var(--ds-fg-muted)] opacity-50 hover:opacity-100 cursor-grab active:cursor-grabbing shrink-0"
                            title={t('dragToReorder')}
                            aria-hidden
                          >
                            <GripVertical className="w-3.5 h-3.5" />
                          </span>
                          <input
                            type="checkbox"
                            className="mt-2 shrink-0 cursor-pointer"
                            checked={checkedIds.has(s.id)}
                            aria-label={s.text || t('noText')}
                            onChange={(e) =>
                              setCheckedIds((prev) => {
                                const next = new Set(prev)
                                if (e.target.checked) next.add(s.id)
                                else next.delete(s.id)
                                return next
                              })
                            }
                            data-testid="ge-sign-check"
                          />
                        </>
                      )}
                      <button
                        type="button"
                        className={`flex-1 min-w-0 text-left px-2 py-1 rounded flex gap-2 cursor-pointer ${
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
                          {(s.tags.length > 0 || s.shape.kind !== 'rect' || s.isLabel) && (
                            <span className="block text-xs opacity-70">
                              {s.isLabel && t('labelBadge')}
                              {s.isLabel && (s.shape.kind !== 'rect' || s.tags.length > 0) && ' · '}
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

          {selected && selectedLayer && selectedLayer.id === activeLayer && checkedIds.size === 0 && (
            <PaneSplitter
              target={signEditorRef}
              container={asideRef}
              edge="below"
              label={t('resizePane')}
              onResize={setSignEditorHeight}
              testId="ge-split-sign-editor"
            />
          )}
          {selected && selectedLayer && selectedLayer.id === activeLayer && checkedIds.size === 0 && (
            <SignEditor
              key={selected.id}
              rootRef={signEditorRef}
              height={signEditorHeight}
              sign={selected}
              index={selectedIndex}
              count={selectedLayer.signs.length}
              disabled={!opened.editable}
              onChange={(patch: SignPatch) =>
                change((d) => updateSign(d, selected.id, patch), `${Object.keys(patch).join(',')}:${selected.id}`)
              }
              onMove={(delta) => change((d) => moveSign(d, selected.id, delta), null)}
              onMoveToIndex={(targetIndex) => change((d) => moveSignToIndex(d, selected.id, targetIndex), null)}
              onFocus={() => setFocus((f) => ({ id: selected.id, n: (f?.n ?? 0) + 1 }))}
              onDelete={removeSelected}
              layers={p.layers}
              layerId={selectedLayer.id}
              onMoveToLayer={moveSelectedToLayer}
            />
          )}
            </>
          )}
        </aside>
      </div>
    </main>
  )
}
