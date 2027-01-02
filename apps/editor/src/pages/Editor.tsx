import { useState, useEffect, useRef, useMemo, useCallback, Suspense, type CSSProperties, type MouseEvent } from 'react'
import { useRouter, useSearchParams } from '@/src/navigation'
import '@annotorious/openseadragon/annotorious-openseadragon.css'
import { parseTEIXML, generateTEIXML } from '@/lib/tei-parser'
import { TEIDocument, TEIZone, TEILine } from '@/types/tei'
import { signIn, useSession } from '@/lib/session'
import { isReadOnly, useRepoAccess } from '@/lib/repo-access'
import { TrialBanner } from '@/components/TrialBanner'
import { TrialSaveDialog, trialSaveTitle } from '@/components/TrialSaveDialog'
import { DraftNotice } from '@/components/DraftNotice'
import { draftKey, removeDraft, storeDraft, takeDraft, type DraftLookup, type SaveDraft } from '@/lib/save-draft'
import { Link, useRouter as useLocaleRouter } from '@/src/i18n/navigation'
import { FileText, FolderOpen, LibraryBig, Save, ScanText, Settings, UserRound } from 'lucide-react'
import { folderOf } from '@/lib/editor-mode'
import { EditorIntro } from '@/components/EditorIntro'
import { TEITextSectionDnD } from '@/components/tei/TEITextSectionDnD'
import { ImageViewer } from '@/components/viewer/ImageViewer'
import { PageNav } from '@/components/viewer/PageNav'
import { useTranslations } from 'use-intl'
import { useSnackbar } from '@/contexts/SnackbarContext'
import { SaveToGitHubDialog } from '@/components/github/SaveToGitHubDialog'
import { bookmarkKey, bookmarkPageIndex, readBookmark, writeBookmark, type Bookmark } from '@/lib/bookmarks'
import { BookAssigneeSelect } from '@/components/editor/BookAssigneeSelect'
import { canvasAssignee, type Assignee, type AssignmentChange } from '@/lib/assignment-change'
import { canvasStatusOf } from '@/lib/canvas-workflow'
import { BookStatusSelect } from '@/components/editor/BookStatusSelect'
import { bookStatusTarget, type EditorBooks } from '@/lib/book-status-target'
import { setFileBookAssignments, setFileBookStatus } from '@/lib/book-store'
import { errorText } from '@/lib/error-text'
import { bookNameOf, headerBookAssignmentChanges, headerBookStatus, headerBookStatusChanges, withBookAssignmentChanges, withBookStatusChanges, type OcrBookStatus } from '@/lib/ocr-books'
import type { StatusChange } from '@/lib/status-change'
import { type BranchTarget, branchFor } from '@/lib/branch-target'
import { FilePanel } from '@/components/editor/FilePanel'
import { AccountPanel } from '@/components/editor/AccountPanel'
import { SettingsPanel } from '@/components/editor/SettingsPanel'
import { TEXT_SIZE_CLASSES, useTextView } from '@/lib/use-text-view'
import { DropError, openDropped, type Dropped } from '@/lib/open-dropped'
import { useFileDrop } from '@/lib/use-file-drop'
import { useLeaveGuard } from '@/lib/use-leave-guard'
import { KeepEditsDialog, type KeepEditsReason } from '@/components/dialogs/KeepEditsDialog'
import { LoadOptionsDialog } from '@/components/dialogs/LoadOptionsDialog'
import { fetchGitHubAPI, onSignInAgain, signInAgain } from '@/lib/github-fetch'
import { base64ToUtf8 } from '@/lib/base64'
import { buildTileSource, resolveImageUrl, type Bundle } from '@/lib/bundle'
import { tileFallbackSource } from '@/lib/tile-fallback'
import {
  FileChangedError,
  GitHubDocumentStore,
  MemoryStore,
  createStoreFromBundle,
  downloadXML,
  type DocumentStore,
} from '@/lib/document-store'
import { useOcr } from '@/lib/ocr/useOcr'
import type { TEIPage } from '@tei-iiif-editor/shared-types'
import type { CropContext } from '@/lib/ocr/crop'
import type { OcrDetection } from '@/lib/ocr/types'
import {
  upsertLineForZone,
  detectionsToZonesAndLines,
  pickedZonesAndLines,
  replacePageWithOcr,
  replaceRangeWithOcr,
  materializeLinesForZones,
  type OcrLineAttrs,
} from '@/lib/ocr/apply'
import { formatPages, type PickedLine } from '@/lib/ocr/batch'
import { OcrPanel } from '@/components/ocr/OcrPanel'
import { EditorRail, railIconClass, railItemClass, railLabelClass, railNoteClass, type RailItem } from '@/components/EditorRail'
import { AssignmentIcon } from '@/components/editor/AssignmentIcon'
import { BookOcrPanel, type PageReading } from '@/components/ocr/BookOcrPanel'
import { EditorBar } from '@/components/editor/EditorBar'
import { BookNeighbours, bookQuery } from '@/components/editor/BookNeighbours'
import { BookStatusLabel } from '@/components/editor/BookStatusLabel'
import { LeaveBookDialog } from '@/components/editor/LeaveBookDialog'
import { PaneSplitter } from '@/components/editor/PaneSplitter'
import { lineTypesOf } from '@/lib/line-types'
import { useEditorView } from '@/lib/use-editor-view'
import { wheelPan } from '@/lib/wheel-pan'
import { panIntoView } from '@/lib/viewer-pan'
import { insertZoneAndLinkedLine, untranscribedPages, type LineAnchor } from '@/lib/tei-edit'
import { editsApart, useHistory } from '@/lib/useHistory'

// Above and below, the text needs a height of its own: without one it takes that of its content, and nothing in it scrolls.
// There the status panel is wide and low, so its two parts are a line each, close together (--line, --line-align, --line-gap).
const LAYOUT_CLASSES = {
  auto: { main: 'flex-col lg:flex-row', text: 'w-full h-[var(--text-height)] lg:w-[var(--text-width)] lg:h-auto order-3 lg:order-1 [--line:row] [--line-align:center] lg:[--line:column] lg:[--line-align:flex-start] lg:[--line-gap:2.5rem]', columns: 'hidden lg:flex lg:order-1', rows: 'flex order-2 lg:hidden', image: 'order-1 lg:order-2' },
  side: { main: 'flex-row', text: 'w-[var(--text-width)] order-1 [--line-gap:2.5rem]', columns: 'flex order-1', rows: 'hidden', image: 'order-2' },
  stacked: { main: 'flex-col', text: 'w-full h-[var(--text-height)] order-3 [--line:row] [--line-align:center]', columns: 'hidden', rows: 'flex order-2', image: 'order-1' },
}
const LAYOUT_KEY = 'tei-editor-layout'

/** The book list (`/books`) of an OCR repository, looked up from `folder` (src/pages/Books.tsx, `booksHref`). */
function booksListHref(owner: string, repo: string, branch: string | undefined, folder: string): string {
  const q = new URLSearchParams({ owner, repo })
  if (branch) q.set('branch', branch)
  if (folder) q.set('folder', folder)
  return `/books?${q.toString()}`
}

/** The page of a file on GitHub. */
function gitHubUrl({ owner, repo, path, branch }: { owner: string; repo: string; path: string; branch?: string }): string {
  return `https://github.com/${owner}/${repo}/blob/${(branch || 'main').split('/').map(encodeURIComponent).join('/')}/${path}`
}

// 'ocr' and 'bookOcr' are the two tabs behind one rail button.
type LeftPanel = 'text' | 'ocr' | 'bookOcr' | 'status' | 'file' | 'settings' | 'account'

/** Shows or hides the overview and the round buttons of an OpenSeadragon viewer. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function showImageParts(viewer: any, { overview, buttons }: { overview: boolean; buttons: boolean }) {
  // Not display: none. The overview measures itself when the viewer changes size, and would be left at 1 x 1 pixel.
  if (viewer.navigator) viewer.navigator.element.style.visibility = overview ? '' : 'hidden'
  if (viewer.buttonGroup) viewer.buttonGroup.element.style.display = buttons ? '' : 'none'
}

/** The save button stands out more the more edits are not saved yet. */
const saveColor = (edits: number) =>
  edits >= 50
    ? 'bg-red-700 text-white hover:bg-red-800'
    : edits >= 20
      ? 'bg-orange-400 text-orange-950 hover:bg-orange-500'
      : edits > 0
        ? 'bg-orange-200 text-orange-950 hover:bg-orange-300'
        : 'text-[var(--ds-fg-muted)] hover:text-[var(--ds-fg)] hover:bg-[var(--ds-surface-2)]'

function HomeContent({ books }: { books?: EditorBooks }) {
  const router = useRouter()
  const localeRouter = useLocaleRouter()
  const searchParams = useSearchParams()
  const { data: session } = useSession()
  const t = useTranslations('Editor')
  const tBookErrors = useTranslations('BookErrors')
  const tBooks = useTranslations('Books')
  const tTrial = useTranslations('Trial')
  const tLoad = useTranslations('LoadXML')
  const { showSnackbar } = useSnackbar()
  // Document state with undo/redo (#236). `setTeiDoc` records each edit;
  // `loadTeiDoc` replaces the document and clears history (a fresh load must
  // not be undoable back into the previous document).
  const {
    state: teiDoc,
    set: setTeiDoc,
    reset: loadTeiDoc,
    undo: historyUndo,
    redo: historyRedo,
    canUndo,
    canRedo,
    edits,
  } = useHistory<TEIDocument | null>(null)
  const [currentPageIndex, setCurrentPageIndex] = useState(0)
  // Bumped by undo/redo to ask the canvas to rebuild its rectangles from the
  // restored document (zones are otherwise pushed to Annotorious imperatively,
  // so a reverted delete/move/resize would not show on the image).
  const [canvasResyncToken, setCanvasResyncToken] = useState(0)
  const [selectedZoneId, setSelectedZoneId] = useState<string | null>(null)
  const [selectedLineId, setSelectedLineId] = useState<string | null>(null)
  // "Continue from page N": offered, never taken automatically (docs/plans/workflow-status.md (d)).
  const [bookmarkOffer, setBookmarkOffer] = useState<{ bookmark: Bookmark; index: number } | null>(null)
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const viewerRef = useRef<any>(null)
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const annotatorRef = useRef<any>(null)
  const containerRef = useRef<HTMLDivElement>(null)
  // OpenSeadragon namespace + the small "#N" label overlays drawn at each
  // rectangle's top-left (so zones are identifiable without the old zone column).
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const osdRef = useRef<any>(null)
  const zoneNumberOverlaysRef = useRef<HTMLElement[]>([])
  // True while we are programmatically rebuilding the canvas from the document
  // (loadZonesAsAnnotations). Annotorious' clearAnnotations() emits a
  // `deleteAnnotation` event for every rectangle it removes (origin LOCAL), and
  // addAnnotation re-adds them — without this guard those events would re-enter
  // handleAnnotationDelete and mutate the document we are syncing FROM (#236:
  // undo wiped zones and the redo stack via exactly this re-entrancy).
  const isSyncingCanvasRef = useRef(false)
  const [isDrawingEnabled, setIsDrawingEnabled] = useState(false)
  const [expandedLineId, setExpandedLineId] = useState<string | null>(null)
  const [isInitialLoadComplete, setIsInitialLoadComplete] = useState(false)
  const [isSaving, setIsSaving] = useState(false)
  const [layout, setLayout] = useState<keyof typeof LAYOUT_CLASSES>('auto')
  useEffect(() => {
    try {
      const saved = localStorage.getItem(LAYOUT_KEY)
      if (saved === 'auto' || saved === 'side' || saved === 'stacked') {
        setLayout(saved)
      }
    } catch {
      // localStorage unavailable (private mode etc.) — keep 'auto'.
    }
  }, [])
  const changeLayout = (next: keyof typeof LAYOUT_CLASSES) => {
    setLayout(next)
    try {
      localStorage.setItem(LAYOUT_KEY, next)
    } catch {
      // localStorage unavailable — the layout still changes for this visit.
    }
  }
  // Going to the book list, or to the book before or after: where the question is about, and the book being opened.
  const [leavingFor, setLeavingFor] = useState<{ href: string; name: string } | null>(null)
  const [opening, setOpening] = useState<string | null>(null)
  // Counts the reads of the address; only the latest one may open its document.
  const loadRunRef = useRef(0)
  const isProcessingAnnotation = useRef(false)
  const [showSaveToGitHubDialog, setShowSaveToGitHubDialog] = useState(false)
  // Trial mode: Save opens a dialog instead of committing (components/TrialSaveDialog.tsx).
  const [showTrialSaveDialog, setShowTrialSaveDialog] = useState(false)
  /** A save found that the sign-in has run out. */
  const [signInGone, setSignInGone] = useState(false)
  /** The edits are on this screen only, and have to be downloaded. */
  const [keepByHand, setKeepByHand] = useState<KeepEditsReason | null>(null)
  const notKeptRef = useRef(false)
  // The GitHub file as opened (text, blob sha), to match a draft kept across sign-in (lib/save-draft.ts).
  const openedFileRef = useRef<{ text: string; sha?: string } | null>(null)
  const draftLookupRef = useRef<{ key: string; taken: DraftLookup; announced?: boolean } | null>(null)
  const [staleDraft, setStaleDraft] = useState<{ draft: SaveDraft; path: string; owner: string; repo: string; branch?: string } | null>(null)
  const [localFileName, setLocalFileName] = useState<string>('')
  // The document as it was opened or last saved; null when what is open is saved nowhere.
  const [savedDoc, setSavedDoc] = useState<TEIDocument | null>(null)
  const [savedEdits, setSavedEdits] = useState<number[]>([]) // the edits in the saved version
  const textView = useTextView()
  const view = useEditorView()
  const panesRef = useRef<HTMLDivElement>(null)
  const [showSaveOptionsDialog, setShowSaveOptionsDialog] = useState(false)
  // Storage backend of the current document (local folder / zip / memory / github).
  const [store, setStore] = useState<DocumentStore>(() => new MemoryStore())
  // A book status committed from the status selector (file-per-book repositories). It applies to the whole book,
  // also over pages given their own status in the page list (Stage 5b). It is kept outside the undo history, so undo
  // never brings back the old status, and is written into the header on every save of the same document
  // (`docForSave`). Tied to the store: loading another document drops it.
  // Assignment changes made in this session (newest first), written with the next text save like the status.
  const [assignOverride, setAssignOverride] = useState<{ store: DocumentStore; changes: AssignmentChange[] } | null>(null)
  const [statusOverride, setStatusOverride] = useState<{ store: DocumentStore; status: OcrBookStatus | null; changes: StatusChange[] } | null>(null)
  // Zone currently hovered from a panel — used to highlight its rectangle.
  const [hoveredZoneId, setHoveredZoneId] = useState<string | null>(null)
  // Client-side OCR (engine selection + run state).
  const ocr = useOcr()
  const cancelOcr = ocr.cancel
  const [ocrBusyZoneId, setOcrBusyZoneId] = useState<string | null>(null)
  // The panels that take turns beside the image. The OCR panels stay mounted behind
  // the others, so a run goes on and its readings are kept.
  const [leftPanel, setLeftPanel] = useState<LeftPanel>('text')
  const [bookOcrProgress, setBookOcrProgress] = useState<string | null>(null)
  // Readings belong to the document they were made from: a new one gets new panels.
  const [documentSerial, setDocumentSerial] = useState(0)
  // The document of now, for a reading that arrives after it was changed or replaced.
  const documentSerialRef = useRef(documentSerial)
  documentSerialRef.current = documentSerial
  const teiDocRef = useRef(teiDoc)
  teiDocRef.current = teiDoc
  // Every way of opening a document ends here. `saved` is false for text that its
  // store does not have yet: a restored draft, or a file opened over the GitHub one.
  const openDocument = (doc: TEIDocument, saved = true) => {
    const opened = materializeLinesForZones(doc)
    cancelOcr()
    loadTeiDoc(opened)
    setSavedDoc(saved ? opened : null)
    setSavedEdits([])
    // The viewer is rebuilt only for another image, and this may be the same one.
    setCanvasResyncToken((n) => n + 1)
    setDocumentSerial((n) => n + 1)
    setLeftPanel('text')
  }
  const unsaved = !!teiDoc && teiDoc !== savedDoc
  // Steps from the saved version, also after undoing past it. A restored draft differs without an edit.
  const unsavedEdits = Math.max(1, editsApart(savedEdits, edits))
  // Readings take minutes to make, so leaving asks for them as it does for edits.
  const [hasReadings, setHasReadings] = useState(false)
  const losesWork = unsaved || hasReadings
  const { letGo, quietly } = useLeaveGuard(losesWork, t('confirmLeave'))
  const [pageLostZoneIds, setPageLostZoneIds] = useState<string[]>([])
  const [bookLostZoneIds, setBookLostZoneIds] = useState<string[]>([])
  const lostZoneIdsRef = useRef<ReadonlySet<string>>(new Set())
  const hoveredZoneIdRef = useRef<string | null>(null)
  useEffect(() => {
    hoveredZoneIdRef.current = hoveredZoneId
  }, [hoveredZoneId])
  // Where a newly drawn zone's empty line is inserted (#234): right after the
  // line the operator last worked at — clicked in the list, selected via its
  // rectangle, or just created — instead of always at the end of the list.
  // A ref (not state) because the Annotorious createAnnotation handler is
  // registered once per page and would otherwise see a stale value.
  const insertAnchorRef = useRef<LineAnchor | null>(null)
  // The click handler of now, for the viewer that is set up once per page.
  const onCanvasClickRef = useRef<(x: number, y: number) => void>(() => {})
  const currentPage = teiDoc?.pages[currentPageIndex]
  // Zone ids whose linked line already has text. Read by the annotation styler
  // to flag *untranscribed* regions (empty linked line) in red, so operators
  // can spot what still needs transcription on the image itself.
  const transcribedZoneIdsRef = useRef<Set<string>>(new Set())
  // All zone ids on the current page. Read by the selectionChanged handler to
  // tell real zones apart from Annotorious's transient in-progress annotation
  // ids (those must not become the insert anchor).
  const pageZoneIdsRef = useRef<Set<string>>(new Set())

  // Annotation style: blue when selected, brighter yellow when hovered (by
  // Annotorious or from a panel via hoveredZoneId), red when the zone has no
  // linked line, calm yellow otherwise.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const styleAnnotation = useCallback((annotation: any, state?: { selected?: boolean; hovered?: boolean }) => {
    if (state?.selected) {
      return { fill: 'rgba(37, 99, 235, 0.30)', stroke: '#2563eb', strokeWidth: 4 }
    }
    const linkHovered = !!annotation?.id && annotation.id === hoveredZoneIdRef.current
    if (state?.hovered || linkHovered) {
      return { fill: 'rgba(234, 179, 8, 0.55)', stroke: '#ca8a04', strokeWidth: 3 }
    }
    // A line that re-reading the page would lose.
    if (annotation?.id && lostZoneIdsRef.current.has(annotation.id)) {
      return { fill: 'rgba(239, 68, 68, 0.35)', stroke: '#dc2626', strokeWidth: 5 }
    }
    // Untranscribed (linked line is empty) → red, so the operator can spot
    // regions still needing text directly on the image.
    if (annotation?.id && !transcribedZoneIdsRef.current.has(annotation.id)) {
      return { fill: 'rgba(239, 68, 68, 0.22)', stroke: '#dc2626', strokeWidth: 2 }
    }
    return { fill: 'rgba(255, 255, 0, 0.30)', stroke: '#eab308', strokeWidth: 2 }
  }, [])

  // Re-apply the annotation style when the panel-hovered zone changes or when
  // the page's zone/line linkage changes (unlinked zones turn red).
  useEffect(() => {
    const transcribed = new Set<string>()
    for (const line of currentPage?.lines ?? []) {
      if (line.corresp && line.text.trim()) transcribed.add(line.corresp.replace('#', ''))
    }
    transcribedZoneIdsRef.current = transcribed
    pageZoneIdsRef.current = new Set((currentPage?.zones ?? []).map(zone => zone.id))
    lostZoneIdsRef.current = new Set(leftPanel === 'bookOcr' ? bookLostZoneIds : leftPanel === 'ocr' ? pageLostZoneIds : [])
    annotatorRef.current?.setStyle(styleAnnotation)
  }, [hoveredZoneId, currentPage, styleAnnotation, leftPanel, pageLostZoneIds, bookLostZoneIds])

  const handleLineHover = (corresp: string | null) =>
    setHoveredZoneId(corresp ? corresp.replace('#', '') : null)

  // The GitHub file ref, derived from the store — the store is the single
  // source of truth for where the document came from and where it saves.
  const currentGitHubFile =
    store.kind === 'github' ? (store as GitHubDocumentStore).ref : null
  const activeStatus = statusOverride?.store === store ? statusOverride : null
  const activeAssign = assignOverride?.store === store ? assignOverride : null
  const docForSave = (doc: TEIDocument): TEIDocument => {
    let header = doc.originalHeader
    if (!header) return doc
    if (activeStatus) header = withBookStatusChanges(header, activeStatus.status, activeStatus.changes)
    if (activeAssign) header = withBookAssignmentChanges(header, activeAssign.changes)
    return header === doc.originalHeader ? doc : { ...doc, originalHeader: header }
  }
  const statusTarget = bookStatusTarget(books, currentGitHubFile)

  // Remember where this browser stopped. While the offer is open the editor sits on page 1 only because it just
  // opened, so nothing is saved until the person moves or answers the offer.
  const bookmarkPageId = currentPage?.id
  const bmOwner = currentGitHubFile?.owner
  const bmRepo = currentGitHubFile?.repo
  const bmBranch = currentGitHubFile?.branch
  const bmPath = currentGitHubFile?.path
  useEffect(() => {
    if (!bmOwner || !bmRepo || !bmPath || !isInitialLoadComplete || !bookmarkPageId || bookmarkOffer) return
    writeBookmark({ owner: bmOwner, repo: bmRepo, branch: bmBranch || undefined, path: bmPath }, { page: currentPageIndex + 1, pageId: bookmarkPageId, ...(selectedLineId ? { line: selectedLineId } : {}) })
  }, [bmOwner, bmRepo, bmBranch, bmPath, isInitialLoadComplete, bookmarkPageId, currentPageIndex, selectedLineId, bookmarkOffer])
  // Moving to another page by hand answers the offer.
  useEffect(() => {
    if (bookmarkOffer && currentPageIndex !== 0) setBookmarkOffer(null)
  }, [bookmarkOffer, currentPageIndex])
  // Trial mode (docs/plans/public-trial.md, C): GitHub says this user cannot push here.
  const repoAccess = useRepoAccess(currentGitHubFile?.owner, currentGitHubFile?.repo)
  // Signed out is always trial mode, without waiting for the access check.
  const readOnly = !!currentGitHubFile && (!session || isReadOnly(repoAccess))
  const currentBranchTarget: BranchTarget | undefined = currentGitHubFile?.branch
    ? { owner: currentGitHubFile.owner, repo: currentGitHubFile.repo, branch: currentGitHubFile.branch }
    : undefined
  
  // The types the document lists in its header, then whatever its lines use besides.
  const originalHeader = teiDoc?.originalHeader
  const lineTypes = useMemo(() => lineTypesOf(originalHeader), [originalHeader])
  const availableTypes = useMemo(() => {
    const defaults = lineTypes.length ? lineTypes.map((x) => x.type) : ['line', 'heading', 'paragraph']
    if (!teiDoc) return defaults

    const types = new Set<string>(defaults)
    teiDoc.pages.forEach(page => {
      page.lines.forEach(line => {
        if (line.type) types.add(line.type)
      })
    })
    return Array.from(types).sort()
  }, [teiDoc, lineTypes])
  
  const availableSubtypes = useMemo(() => {
    if (!teiDoc) return []
    
    const subtypes = new Set<string>()
    teiDoc.pages.forEach(page => {
      page.lines.forEach(line => {
        if (line.subtype) subtypes.add(line.subtype)
      })
    })
    return Array.from(subtypes).sort()
  }, [teiDoc])

  // Update URL when page or GitHub file changes
  useEffect(() => {
    if (teiDoc && currentPageIndex >= 0 && isInitialLoadComplete) {
      const params = new URLSearchParams(window.location.search)
      const currentPageParam = params.get('page')
      const newPageParam = (currentPageIndex + 1).toString()
      
      let shouldUpdate = false
      
      // Update page parameter only if changed
      if (currentPageParam !== newPageParam) {
        params.set('page', newPageParam)
        shouldUpdate = true
      }
      
      // Update GitHub file parameters only if changed
      if (currentGitHubFile) {
        const currentOwner = params.get('gh_owner')
        const currentRepo = params.get('gh_repo')
        const currentPath = params.get('gh_path')
        const currentBranch = params.get('gh_branch') || undefined
        const targetBranch = currentGitHubFile.branch || undefined

        if (currentOwner !== currentGitHubFile.owner ||
            currentRepo !== currentGitHubFile.repo ||
            currentPath !== currentGitHubFile.path ||
            currentBranch !== targetBranch) {
          params.set('gh_owner', currentGitHubFile.owner)
          params.set('gh_repo', currentGitHubFile.repo)
          params.set('gh_path', currentGitHubFile.path)
          if (targetBranch) {
            params.set('gh_branch', targetBranch)
          } else {
            params.delete('gh_branch')
          }
          params.delete('branch')
          shouldUpdate = true
        }
      } else {
        if (params.has('gh_owner') || params.has('gh_repo') || params.has('gh_path') || params.has('gh_branch')) {
          params.delete('gh_owner')
          params.delete('gh_repo')
          params.delete('gh_path')
          params.delete('gh_branch')
          shouldUpdate = true
        }
      }
      
      // Only update URL if something actually changed
      if (shouldUpdate) {
        quietly(() => router.push(`?${params.toString()}`, { scroll: false }))
      }
    }
  }, [currentPageIndex, teiDoc, currentGitHubFile, router, isInitialLoadComplete, quietly])

  // Load file on mount and handle URL params
  useEffect(() => {
    const loadFromURL = async () => {
      // Check for sample parameter in URL
      const sampleParam = searchParams.get('sample')
      if (sampleParam && !isInitialLoadComplete) {
        // Map sample keys → file path + display name. The `english` key now
        // serves the bundled OCR sample (a facsimile with empty lines), ideal
        // for trying client-side OCR.
        const samples: Record<string, { path: string; name: string }> = {
          japanese: { path: '/samples/sample-tei.xml', name: 'sample-tei.xml' },
          // The English sample is the full, transcribed OCR result (as published
          // in tei-tools).
          english: { path: '/samples/ocr-sample/tei.xml', name: 'ocr-sample.xml' },
          // Demo-only variants (not surfaced in the sample buttons):
          //   ocr-empty — zones present but lines empty (per-zone OCR demo)
          //   ocr-blank — page image only, no zones (full-page OCR demo)
          'ocr-empty': { path: '/samples/ocr-sample/tei-empty.xml', name: 'ocr-sample-empty.xml' },
          //   tonggu    — one region on page 1, none on page 2 (docs/modes/ocr/tonggu-ocr)
          tonggu: { path: '/samples/tonggu-ocr/tei.xml', name: 'tonggu-sample.xml' },
          'ocr-blank': { path: '/samples/ocr-sample/tei-blank.xml', name: 'ocr-sample-blank.xml' },
        }
        const sample = samples[sampleParam]
        if (sample) {
          try {
            const response = await fetch(sample.path)
            if (response.ok) {
              const content = await response.text()
              const doc = await parseTEIXML(content)
              setStore(new MemoryStore(sample.name))
              openDocument(doc)
              setLocalFileName(sample.name)
              setIsInitialLoadComplete(true)
              return
            }
          } catch {
            // Fall through to other loading methods
          }
        }
      }

      // Check for GitHub file parameters in URL
      const ghOwner = searchParams.get('gh_owner')
      const ghRepo = searchParams.get('gh_repo')
      const ghPath = searchParams.get('gh_path')
      const ghBranch = (searchParams.get('gh_branch') || searchParams.get('branch') || '').trim() || undefined
      const run = ++loadRunRef.current

      // Skip if we've already attempted to load this file on the same branch
      if (isInitialLoadComplete &&
          currentGitHubFile &&
          currentGitHubFile.owner === ghOwner &&
          currentGitHubFile.repo === ghRepo &&
          currentGitHubFile.path === ghPath &&
          (currentGitHubFile.branch || undefined) === ghBranch) {
        setOpening(null)
        return
      }

      // Signed out too: EditorModeSwitch waited for the session, so the right route is set.
      if (ghOwner && ghRepo && ghPath) {
        // Load GitHub file
        if (teiDoc) setOpening(ghPath)
        try {
          const q = new URLSearchParams({ owner: ghOwner, repo: ghRepo, path: ghPath })
          if (ghBranch) q.set('ref', ghBranch)
          const response = await fetchGitHubAPI(`/api/github/files?${q.toString()}`)
          if (response.ok) {
            const data = await response.json()
            if (data.type === 'file') {
              const content = base64ToUtf8(data.content.content)
              let doc = await parseTEIXML(content)
              // Another file was asked for in the meantime, or this one is being read again (the session settles).
              // Opening it a second time would go back to its first page.
              if (loadRunRef.current !== run) return
              const sha: string | undefined = data.content.sha
              openedFileRef.current = { text: content, sha }
              // Edits kept across sign-in: restore them only if the file is still the one they started from.
              const target = { owner: ghOwner, repo: ghRepo, path: ghPath, branch: ghBranch }
              // The URL effect can start twice for one file (the session settles); both must see the same answer,
              // so the lookup is remembered for the file that is being opened (one entry).
              const lookupKey = `${draftKey(target)}\n${sha ?? ''}`
              if (draftLookupRef.current?.key !== lookupKey) {
                draftLookupRef.current = { key: lookupKey, taken: takeDraft(target, { text: content, sha }) }
              }
              const taken = draftLookupRef.current.taken
              let restored = false
              if (taken.status === 'restore' && taken.draft.editor === 'ocr') {
                try {
                  doc = await parseTEIXML(taken.draft.xml)
                  restored = true
                } catch {
                  // An unreadable draft is dropped; the file opens as it is.
                }
              } else if (taken.status === 'stale') {
                setStaleDraft({ draft: taken.draft, ...target })
              }
              setStore(new GitHubDocumentStore(
                { owner: ghOwner, repo: ghRepo, path: ghPath, ...(ghBranch ? { branch: ghBranch } : {}) },
                t('updateFileCommitMessage', { path: ghPath }),
                content,
              ))
              openDocument(doc, !restored)
              setSelectedZoneId(null)
              setSelectedLineId(null)
              insertAnchorRef.current = null
              setOpening(null)
              if (restored && draftLookupRef.current && !draftLookupRef.current.announced) {
                draftLookupRef.current.announced = true
                showSnackbar(tTrial('draftRestored'), 'info', 10000)
              }

              // Check for page parameter
              const pageParam = searchParams.get('page')
              if (pageParam) {
                const pageIndex = parseInt(pageParam) - 1
                if (!isNaN(pageIndex) && pageIndex >= 0 && pageIndex < doc.pages.length) {
                  setCurrentPageIndex(pageIndex)
                }
                setBookmarkOffer(null)
              } else {
                setCurrentPageIndex(0)
                // No page in the link: offer the place this browser stopped at. A link with a page is never overridden.
                const bm = readBookmark(target)
                const index = bm ? bookmarkPageIndex(bm, doc.pages.map((p) => p.id)) : null
                setBookmarkOffer(bm && index !== null && index > 0 ? { bookmark: bm, index } : null)
              }
              setIsInitialLoadComplete(true)
              return
            }
          }
        } catch (error) {
          console.error('Error loading GitHub file:', error)
        }
        if (loadRunRef.current !== run) return
        // The document that was open stays, and so does its address.
        if (teiDoc && currentGitHubFile) {
          setOpening(null)
          showSnackbar(t('openBookFailed', { path: ghPath }), 'error')
          quietly(() => router.replace(`?${bookQuery(currentGitHubFile)}&page=${currentPageIndex + 1}`, { scroll: false }))
          return
        }
        setOpening(null)
      }

      // No default file loading - just set initial load complete
      setIsInitialLoadComplete(true)
    }

    loadFromURL()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams, session])

  const handleLoadXML = async (content: string, fileName?: string, asNew = false) => {
    try {
      const doc = await parseTEIXML(content)
      // An "overwrite" load keeps the GitHub association so the new content can
      // be committed back; otherwise this is a fresh in-memory document.
      const fresh = asNew || store.kind !== 'github'
      if (fresh) setStore(new MemoryStore(fileName ?? 'document.xml'))
      openDocument(doc, fresh)
      if (!fresh) (store as GitHubDocumentStore).ownHeader = true
      // Keep current page if within bounds, otherwise reset to 0
      if (currentPageIndex >= doc.pages.length) {
        setCurrentPageIndex(0)
      }
      setSelectedZoneId(null)
      setSelectedLineId(null)
      // Keep GitHub file info if exists (for overwrite)
      // Only store filename if no GitHub file is loaded
      if ((asNew || !currentGitHubFile) && fileName) {
        setLocalFileName(fileName)
      }
    } catch {
      showSnackbar(t('errorParsingFile'), 'error')
    }
  }

  // Load a bundle (tei.xml + images/) from a local folder or .zip archive.
  const handleLoadBundle = async (bundle: Bundle) => {
    try {
      const doc = await parseTEIXML(bundle.content)
      setStore(createStoreFromBundle(bundle))
      openDocument(doc)
      setCurrentPageIndex(0)
      setSelectedZoneId(null)
      setSelectedLineId(null)
      setLocalFileName(bundle.fileName)
    } catch {
      showSnackbar(t('errorParsingFile'), 'error')
    }
  }

  // Release the store's resources (object URLs) when replaced or on unmount.
  useEffect(() => {
    return () => store.dispose()
  }, [store])

  // A file or folder opens the same way whether it is dropped on the window or chosen
  // in the file panel. With a GitHub file open it waits while the user says what it is for.
  const pendingDropRef = useRef<Dropped | null>(null)
  const openDrop = (dropped: Dropped, asNew = false) => {
    pendingDropRef.current = null
    setShowSaveOptionsDialog(false)
    if (dropped.kind === 'bundle') void handleLoadBundle(dropped.bundle)
    else void handleLoadXML(dropped.content, dropped.fileName, asNew)
  }
  const offerFile = (file: Dropped) => {
    if (currentGitHubFile) {
      pendingDropRef.current = file
      setShowSaveOptionsDialog(true)
    } else if (!losesWork || confirm(t('confirmReplaceDocument'))) {
      openDrop(file)
    }
  }
  const dragging = useFileDrop(async (data) => {
    // Another dialog is in the middle of something with the present document.
    if (showSaveToGitHubDialog || showTrialSaveDialog || keepByHand || isSaving) return
    try {
      const dropped = await openDropped(data)
      offerFile(dropped)
    } catch (e) {
      showSnackbar(tLoad(e instanceof DropError ? e.code : 'errorLoading'), 'error')
    }
  })

  // The file panel's "replace this book's XML": the place to save to stays, so no question about that.
  const handleReplaceXML = (file: Dropped) => {
    const open = currentGitHubFile?.path.split('/').pop()
    if (file.kind === 'xml' && open && file.fileName !== 'document.xml' && file.fileName !== open) {
      if (!confirm(t('confirmReplaceOtherName', { open, chosen: file.fileName }))) return
    }
    if (!losesWork || confirm(t('confirmReplaceDocument'))) openDrop(file)
  }

  const handleOverwriteLoad = () => {
    if (pendingDropRef.current) openDrop(pendingDropRef.current)
  }

  const handleLoadAsNew = () => {
    if (pendingDropRef.current) openDrop(pendingDropRef.current, true)
  }

  // The overview and the round buttons on the image can be put away in the settings.
  const imagePartsRef = useRef({ overview: true, buttons: true })
  imagePartsRef.current = { overview: !view.overviewHidden, buttons: !view.imageButtonsHidden }
  useEffect(() => {
    if (viewerRef.current) showImageParts(viewerRef.current, imagePartsRef.current)
  }, [view.overviewHidden, view.imageButtonsHidden])

  const wheelPansRef = useRef(false)
  wheelPansRef.current = view.wheelPans

  // Initialize OpenSeadragon viewer when page changes
  useEffect(() => {
    if (!containerRef.current || !currentPage?.graphic?.url) return

    // Clean up previous viewer
    if (annotatorRef.current) {
      annotatorRef.current.destroy()
      annotatorRef.current = null
    }
    if (viewerRef.current) {
      viewerRef.current.destroy()
      viewerRef.current = null
    }

    // The page may be turned while the module loads: only the latest page gets a viewer.
    let cancelled = false

    // Dynamically import OpenSeadragon
    import('openseadragon').then((OpenSeadragon) => {
      if (cancelled || !containerRef.current) return
      osdRef.current = OpenSeadragon.default
      // Resolve the page image: a bundle/local image becomes a simple (non-tiled)
      // image source, a IIIF Image API URL becomes its info.json tiled source.
      const tileSource = buildTileSource(currentPage.graphic?.url, store.imageSources)
      if (!tileSource) return

      // Create new viewer
      const viewer = OpenSeadragon.default({
        element: containerRef.current,
        prefixUrl: 'https://cdn.jsdelivr.net/npm/openseadragon@5.0/build/openseadragon/images/',
        tileSources: tileSource,
        showNavigator: true,
        navigatorPosition: 'BOTTOM_RIGHT',
        showRotationControl: true,
        animationTime: 0.5,
        zoomPerSecond: 2, // holding the + or - button; the default (1) does nothing
        minZoomLevel: 0.5,
        maxZoomLevel: 10,
        gestureSettingsMouse: {
          clickToZoom: false
        }
      })

      viewerRef.current = viewer
      showImageParts(viewer, imagePartsRef.current)

      // Heard before the viewer, which only zooms and skips turns that come fast.
      viewer.container.addEventListener(
        'wheel',
        (e: WheelEvent) => {
          const move = viewer.navigator?.element.contains(e.target as Node) ? null : wheelPan(e, wheelPansRef.current)
          if (!move) return
          e.preventDefault()
          e.stopPropagation()
          viewer.viewport.panBy(viewer.viewport.deltaPointsFromPixels(new OpenSeadragon.default.Point(move.x, move.y)))
          viewer.viewport.applyConstraints()
        },
        { capture: true, passive: false },
      )

      // A click beside the regions leaves the other panels for the text. On a region it
      // only does so where the selection has no use: the OCR panel reads the selected one.
      viewer.addHandler('canvas-click', (event) => {
        if (!event.quick) return
        const at = viewer.world.getItemAt(0)?.viewerElementToImageCoordinates(event.position)
        if (at) onCanvasClickRef.current(at.x, at.y)
      })

      // Add error handler
      // A IIIF-looking URL whose server has no info.json: retry once with the picture itself.
      let retried = false
      viewer.addHandler('open-failed', () => {
        if (retried) return
        retried = true
        const fallback = tileFallbackSource(resolveImageUrl(currentPage.graphic?.url ?? '', store.imageSources), tileSource)
        if (fallback) viewer.open(fallback)
      })

      // Setup Annotorious when viewer is ready
      viewer.addHandler('open', async () => {
        
        // Wait for tile to be fully loaded
        viewer.addOnceHandler('tile-loaded', async () => {
          
          // Dynamically import Annotorious
          const { createOSDAnnotator } = await import('@annotorious/openseadragon')
          // On a viewer that is gone, Annotorious throws and stays broken until the page is reloaded.
          if (cancelled) return
        
        // Create Annotorious instance with drawing disabled by default
        const anno = createOSDAnnotator(viewer, {
          drawingEnabled: false
        })
        // Select the rectangle tool — without a tool, enabling drawing mode
        // does nothing and dragging on the image cannot create a zone.
        anno.setDrawingTool('rectangle')

        annotatorRef.current = anno
        
        // Remove forced initialization to prevent issues
        
        // Style annotations by state (selected / hovered / panel-hovered).
        anno.setStyle(styleAnnotation as Parameters<typeof anno.setStyle>[0])
        
        
        // Drawing mode is already enabled in constructor

        // Listen for annotation events
        anno.on('createAnnotation', (annotation: any) => { // eslint-disable-line @typescript-eslint/no-explicit-any
          handleAnnotationCreate(annotation)
        })

        anno.on('updateAnnotation', (annotation: any) => { // eslint-disable-line @typescript-eslint/no-explicit-any
          handleAnnotationUpdate(annotation)
        })

        anno.on('deleteAnnotation', (annotation: any) => { // eslint-disable-line @typescript-eslint/no-explicit-any
          handleAnnotationDelete(annotation)
        })

        anno.on('selectionChanged', (selected: any[]) => { // eslint-disable-line @typescript-eslint/no-explicit-any
          if (selected.length > 0) {
            const selectedAnnotation = selected[0]
            const annotationId = selectedAnnotation.id || selectedAnnotation
            setSelectedZoneId(annotationId)
            // Highlight the matching text line too, so selecting a rectangle
            // on the image lights up its line on the left.
            setSelectedLineId(`#${annotationId}`)
            // Only a real zone of the page may become the insert anchor —
            // Annotorious also fires this with transient ids while a new
            // rectangle is being drawn, which must not clobber the anchor.
            if (pageZoneIdsRef.current.has(annotationId)) {
              insertAnchorRef.current = { corresp: `#${annotationId}` }
            }
          } else {
            setSelectedZoneId(null)
            setSelectedLineId(null)
            // Keep the insert anchor: starting to draw a rectangle clears the
            // selection first, and the new line must still land at the anchor.
          }
        })

        // Load existing zones. The annotator is ready synchronously after
        // createOSDAnnotator, and the image is in place (we are inside the
        // 'tile-loaded' handler) — no delay is needed.
        loadZonesAsAnnotations()
        renderZoneNumberOverlays()
        })
      })
    })

    return () => {
      cancelled = true
      if (annotatorRef.current) {
        annotatorRef.current.destroy()
        annotatorRef.current = null
      }
      if (viewerRef.current) {
        viewerRef.current.destroy()
        viewerRef.current = null
      }
    }
  }, [currentPageIndex, currentPage?.graphic?.url, store]) // eslint-disable-line react-hooks/exhaustive-deps

  // Draw a small "#N" label just outside each rectangle using OSD overlays so
  // they track pan/zoom. Place it by the rectangle's shape — a proxy for writing
  // direction — so it never lands on the text: a wide box (a horizontal line)
  // gets the label to its LEFT, a tall box (a vertical column) gets it ABOVE.
  // Re-run whenever the page's zones change.
  const renderZoneNumberOverlays = useCallback(() => {
    const viewer = viewerRef.current
    const OSD = osdRef.current
    if (!viewer || !OSD || !currentPage) return
    for (const el of zoneNumberOverlaysRef.current) {
      try { viewer.removeOverlay(el) } catch { /* viewer may be gone */ }
    }
    zoneNumberOverlaysRef.current = []
    currentPage.zones.forEach((zone, index) => {
      const x = Number(zone.ulx)
      const y = Number(zone.uly)
      if (Number.isNaN(x) || Number.isNaN(y)) return
      const w = Number(zone.lrx) - x
      const h = Number(zone.lry) - y
      const el = document.createElement('div')
      el.textContent = `#${index + 1}`
      el.style.cssText =
        'font-size:10px;line-height:1;padding:1px 4px;border-radius:3px;' +
        'background:rgba(17,24,39,0.72);color:#fff;pointer-events:none;white-space:nowrap;'
      try {
        // Anchor at the rectangle's top-left corner. A wide (horizontal) box
        // hangs the label to the LEFT (TOP_RIGHT placement → grows left); a tall
        // (vertical) box hangs it ABOVE (BOTTOM_LEFT placement → grows up).
        const isWide = !(h > w) // square or wider → treat as a horizontal line
        const placement = isWide ? OSD.Placement.TOP_RIGHT : OSD.Placement.BOTTOM_LEFT
        const location = viewer.viewport.imageToViewportCoordinates(x, y)
        viewer.addOverlay({ element: el, location, placement })
        zoneNumberOverlaysRef.current.push(el)
      } catch { /* viewer not ready */ }
    })
  }, [currentPage])

  // Keep the number labels in sync when zones are added/removed/renumbered.
  useEffect(() => {
    renderZoneNumberOverlays()
  }, [renderZoneNumberOverlays])

  const loadZonesAsAnnotations = () => {
    if (!annotatorRef.current || !currentPage) return

    // Count zones we cannot render so the user is told (silent drops make the
    // list count and the on-image rectangles disagree with no explanation).
    let skipped = 0

    // Build every rectangle, then replace the canvas in ONE setAnnotations call.
    //
    // Why not clearAnnotations()+addAnnotation(): clearAnnotations() removes with
    // Annotorious origin LOCAL, which makes it emit a `deleteAnnotation` event
    // per rectangle — and it emits them ASYNCHRONOUSLY, so they land after this
    // function returns and re-enter handleAnnotationDelete, deleting the very
    // zones we are syncing FROM. That is what corrupted undo/redo in #236 (a
    // single undo unlinked every zone; redo never re-enabled). setAnnotations()
    // does a full replace with origin REMOTE (like addAnnotation), which emits
    // NO lifecycle events — so the rebuild can never feed back into the document.
    const annotations = currentPage.zones
      .map((zone, index) => {
        const x = Number(zone.ulx)
        const y = Number(zone.uly)
        const width = Number(zone.lrx) - Number(zone.ulx)
        const height = Number(zone.lry) - Number(zone.uly)

        if (isNaN(x) || isNaN(y) || isNaN(width) || isNaN(height) || width <= 0 || height <= 0) {
          skipped++
          return null
        }

        // Label the rectangle with its 1-based number, matching the Zones list.
        return {
          id: zone.id,
          bodies: [{ type: 'TextualBody', value: `${index + 1}`, purpose: 'tagging' }],
          target: {
            annotation: zone.id,
            selector: {
              type: 'RECTANGLE',
              geometry: {
                bounds: { minX: x, minY: y, maxX: x + width, maxY: y + height },
                x,
                y,
                w: width, // Use 'w' instead of 'width'
                h: height, // Use 'h' instead of 'height'
              },
            },
            creator: { isGuest: true, id: 'system' },
            created: new Date().toISOString(),
          },
        }
      })
      .filter(Boolean)

    // Belt-and-suspenders: setAnnotations emits no events, but guard anyway so a
    // future version that does cannot re-enter the mutation handlers.
    isSyncingCanvasRef.current = true
    try {
      annotatorRef.current.setAnnotations(annotations)
    } catch {
      /* ignore — the document is the source of truth regardless */
    } finally {
      isSyncingCanvasRef.current = false
    }

    if (skipped > 0) {
      showSnackbar(t('zonesSkipped', { count: skipped }), 'error')
    }
  }

  // Rebuild the on-image rectangles + number labels from the document after an
  // undo/redo. Skipped on first render (token 0) so it does not double the
  // initial load that the viewer-init effect already performs.
  useEffect(() => {
    if (canvasResyncToken === 0) return
    loadZonesAsAnnotations()
    renderZoneNumberOverlays()
    // The previously selected rectangle may no longer exist (or a deleted one
    // may be back) — drop the selection rather than point at a stale id.
    setSelectedZoneId(null)
    annotatorRef.current?.setSelected?.(null)
  }, [canvasResyncToken]) // eslint-disable-line react-hooks/exhaustive-deps

  const handleAnnotationCreate = (annotation: any) => { // eslint-disable-line @typescript-eslint/no-explicit-any
    if (isSyncingCanvasRef.current) return
    if (!teiDoc || !currentPage) return

    // Prevent re-entry while processing
    if (isProcessingAnnotation.current) {
      return
    }

    isProcessingAnnotation.current = true
    
    // Extract coordinates from the annotation
    const selector = annotation.target?.selector
    if (selector) {
      let ulx = 0, uly = 0, lrx = 0, lry = 0
      
      // Handle RECTANGLE type (Annotorious v3 format)
      if (selector.type === 'RECTANGLE' && selector.geometry) {
        const geom = selector.geometry
        ulx = Math.round(geom.x)
        uly = Math.round(geom.y)
        lrx = Math.round(geom.x + geom.w)
        lry = Math.round(geom.y + geom.h)
      }
      // Handle RectangleSelector format (legacy)
      else if (selector.type === 'RectangleSelector') {
        ulx = Math.round(selector.x)
        uly = Math.round(selector.y)
        lrx = Math.round(selector.x + selector.width)
        lry = Math.round(selector.y + selector.height)
      }
      // Handle W3C format (FragmentSelector)
      else if (selector.type === 'FragmentSelector' && selector.value) {
        const match = selector.value.match(/xywh=pixel:(\d+),(\d+),(\d+),(\d+)/)
        if (match) {
          const [, x, y, w, h] = match.map(Number)
          ulx = x
          uly = y
          lrx = x + w
          lry = y + h
        }
      }
      
      if (lrx > ulx && lry > uly) {
        // Generate a new zone ID with UUID
        const uuid = crypto.randomUUID()
        const zoneId = `zone-${uuid}`
        
        const newZone: TEIZone = {
          id: zoneId,
          ulx,
          uly,
          lrx,
          lry
        }

        // Add the zone AND an empty line linked to it (unified model: every
        // region is a row in the text list — an untranscribed one is an empty
        // line, filled in place by typing or OCR).
        const newLine: TEILine = {
          id: crypto.randomUUID(),
          corresp: `#${zoneId}`,
          n: '',
          type: 'line',
          text: '',
        }
        // Snapshot the anchor NOW: the state updater runs later (batched), and
        // Annotorious fires further selection events synchronously after this
        // handler which would otherwise change the anchor before it is read.
        const anchor = insertAnchorRef.current
        setTeiDoc(prevDoc =>
          insertZoneAndLinkedLine(prevDoc!, currentPageIndex, newZone, newLine, anchor)
        )
        // Anchor the next draw on this line, so consecutive rectangles produce
        // lines in drawing order rather than all piling up after the same line.
        insertAnchorRef.current = { lineId: newLine.id }
        // Open the new line's panel; TEITextSectionDnD scrolls it into view, so
        // the operator sees where it landed and can type the transcription.
        setExpandedLineId(newLine.id)


        // Drawing mode stays on so regions can be added continuously —
        // the user exits by toggling "Add region" off.
        if (annotatorRef.current) {
          // Clear selection first to prevent UI flashing
          annotatorRef.current.setSelected(null)

          // Label the rectangle with its 1-based number, matching the Zones list.
          const newLabel = `${(currentPage?.zones.length ?? 0) + 1}`

          // Delete the original annotation and create a new one with the correct ID
          annotatorRef.current.removeAnnotation(annotation)

          // Create new annotation with the correct ID
          const newAnnotation = {
            ...annotation,
            id: zoneId,
            bodies: [{
              type: 'TextualBody',
              value: newLabel,
              purpose: 'tagging'
            }]
          }
          
          // Add the new annotation
          annotatorRef.current.addAnnotation(newAnnotation)
          
          // Force set the selected zone ID
          setSelectedZoneId(zoneId)

          // Select the newly created annotation — it is in the store now.
          annotatorRef.current.setSelected(zoneId)
        }
      }
    }

    // Always reset the re-entry flag — a zero-area or unparseable annotation
    // used to leave it stuck on true, silently blocking every later draw.
    isProcessingAnnotation.current = false
  }

  const handleAnnotationUpdate = (annotation: any) => { // eslint-disable-line @typescript-eslint/no-explicit-any
    if (isSyncingCanvasRef.current) return
    if (!teiDoc || !currentPage) return
    
    // Extract coordinates from the annotation
    const selector = annotation.target?.selector
    if (selector) {
      let ulx = 0, uly = 0, lrx = 0, lry = 0
      
      // Handle RECTANGLE type (Annotorious v3 format)
      if (selector.type === 'RECTANGLE' && selector.geometry) {
        const geom = selector.geometry
        ulx = Math.round(geom.x)
        uly = Math.round(geom.y)
        lrx = Math.round(geom.x + geom.w)
        lry = Math.round(geom.y + geom.h)
      }
      // Handle RectangleSelector format (legacy)
      else if (selector.type === 'RectangleSelector') {
        ulx = Math.round(selector.x)
        uly = Math.round(selector.y)
        lrx = Math.round(selector.x + selector.width)
        lry = Math.round(selector.y + selector.height)
      }
      // Handle W3C format (FragmentSelector)
      else if (selector.type === 'FragmentSelector' && selector.value) {
        const match = selector.value.match(/xywh=pixel:(\d+),(\d+),(\d+),(\d+)/)
        if (match) {
          const [, x, y, w, h] = match.map(Number)
          ulx = x
          uly = y
          lrx = x + w
          lry = y + h
        }
      }
      
      if (lrx > ulx && lry > uly) {
        setTeiDoc(prevDoc => ({
          ...prevDoc!,
          pages: prevDoc!.pages.map((page, idx) => {
            if (idx !== currentPageIndex) return page
            return {
              ...page,
              zones: page.zones.map(zone => 
                zone.id === annotation.id 
                  ? { ...zone, ulx, uly, lrx, lry }
                  : zone
              )
            }
          })
        }))
        
      }
    }
  }

  const handleAnnotationDelete = (annotation: any) => { // eslint-disable-line @typescript-eslint/no-explicit-any
    // Ignore any events emitted while we programmatically rebuild the canvas
    // (see loadZonesAsAnnotations) — they are not user deletions (#236).
    if (isSyncingCanvasRef.current) return
    if (!teiDoc || !currentPage) return

    const deletedRef = `#${annotation.id}`
    setTeiDoc(prevDoc => {
      // handleDeleteZone reaches here twice (Annotorious's deleteAnnotation
      // event, then its own call). When the zone is already gone, return the
      // same document so undo does not get an empty step (#43).
      const target = prevDoc!.pages[currentPageIndex]
      if (
        !target.zones.some(zone => zone.id === annotation.id) &&
        !target.lines.some(line => line.corresp === deletedRef)
      ) {
        return prevDoc
      }
      return {
        ...prevDoc!,
        pages: prevDoc!.pages.map((page, idx) => {
          if (idx !== currentPageIndex) return page
          return {
            ...page,
            zones: page.zones.filter(zone => zone.id !== annotation.id),
            // Clear references to the deleted zone so no line dangles.
            lines: page.lines.map(line =>
              line.corresp === deletedRef ? { ...line, corresp: '' } : line,
            ),
          }
        })
      }
    })

    setSelectedZoneId(null)
  }

  onCanvasClickRef.current = (x, y) => {
    if (!teiDoc || isDrawingEnabled || leftPanel === 'text') return
    const onZone = currentPage?.zones.some((z) => x >= z.ulx && x <= z.lrx && y >= z.uly && y <= z.lry)
    if (onZone && (leftPanel === 'ocr' || leftPanel === 'bookOcr')) return
    setLeftPanel('text')
  }

  // Move the image, without zooming, until the whole region is in view.
  const showZone = (zone: TEIZone) => {
    const viewer = viewerRef.current
    const image = viewer?.world.getItemAt(0)
    if (!image) return
    const move = panIntoView(
      image.imageToViewportRectangle(zone.ulx, zone.uly, zone.lrx - zone.ulx, zone.lry - zone.uly),
      viewer.viewport.getBounds(),
    )
    if (move) viewer.viewport.panBy(new osdRef.current.Point(move.x, move.y))
  }

  const handleLineClick = (line: TEILine) => {
    setSelectedLineId(line.corresp)
    // The clicked line becomes the insert anchor for newly drawn zones — by
    // stable id, so it also works for lines with no linked zone.
    insertAnchorRef.current = { lineId: line.id }

    // A line with no linked zone has nothing to highlight on the image.
    if (!line.corresp) {
      setSelectedZoneId(null)
      return
    }

    const zoneId = line.corresp.replace('#', '')
    setSelectedZoneId(zoneId)

    if (annotatorRef.current && currentPage) {
      const zone = currentPage.zones.find(z => z.id === zoneId)
      if (zone) {
        // Select the annotation for highlight
        annotatorRef.current.setSelected(zoneId)
        showZone(zone)
      }
    }
  }

  const handleToggleDrawing = () => {
    if (annotatorRef.current) {
      // Toggle drawing mode
      const newMode = !isDrawingEnabled
      // A click with a region still selected only deselects it, so the first corner would be lost.
      if (newMode) annotatorRef.current.setSelected(null)
      annotatorRef.current.setDrawingEnabled(newMode)
      setIsDrawingEnabled(newMode)
      // The region just drawn stays selected, so the OCR panel offers "the selected
      // region only". Dropping it made the panel fall back to the whole page, and a
      // whole-page reading replaces every line.
    }
  }

  // Delete a zone — by id or the current selection.
  const handleDeleteZone = (zoneId?: string) => {
    const id = zoneId ?? selectedZoneId
    if (!id) return

    // Remove the rectangle from the image canvas. Annotorious v3 accepts either
    // the live annotation object or its id; pass the object when getAnnotations()
    // can resolve it, otherwise fall back to the id so the rectangle is removed
    // even when the lookup misses (previously the miss left it on the image).
    const anno = annotatorRef.current
    if (anno) {
      try {
        const live = (anno.getAnnotations?.() ?? []).find((a: any) => a.id === id) // eslint-disable-line @typescript-eslint/no-explicit-any
        anno.removeAnnotation(live ?? id)
      } catch { /* ignore — the document is reconciled below regardless */ }
    }

    // Always reconcile the document so the zone and any line link are cleared.
    // Idempotent: safe even when removeAnnotation already emitted a delete event
    // that ran this same reconciler.
    handleAnnotationDelete({ id })
  }

  // Delete / Backspace removes the selected rectangle — but never while the
  // caret is in a text field (line editing, manual transcription, etc.).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Delete' && e.key !== 'Backspace') return
      if (!selectedZoneId) return
      const el = document.activeElement as HTMLElement | null
      const tag = el?.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA' || el?.isContentEditable) return
      e.preventDefault()
      handleDeleteZone(selectedZoneId)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [selectedZoneId]) // eslint-disable-line react-hooks/exhaustive-deps

  // Undo / redo a document edit (#236). Each also asks the canvas to rebuild
  // its rectangles from the restored document — zone edits are pushed to
  // Annotorious imperatively, so the image would otherwise lag the document.
  const handleUndo = useCallback(() => {
    historyUndo()
    setCanvasResyncToken(t => t + 1)
  }, [historyUndo])
  const handleRedo = useCallback(() => {
    historyRedo()
    setCanvasResyncToken(t => t + 1)
  }, [historyRedo])

  // Ctrl/⌘+Z to undo, Ctrl/⌘+Shift+Z (or Ctrl+Y) to redo — but never while the
  // caret is in a text field, so the browser's native text undo keeps working
  // while typing a transcription.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey
      if (!mod) return
      const key = e.key.toLowerCase()
      if (key !== 'z' && key !== 'y') return
      const el = document.activeElement as HTMLElement | null
      const tag = el?.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA' || el?.isContentEditable) return
      const isRedo = key === 'y' || (key === 'z' && e.shiftKey)
      e.preventDefault()
      if (isRedo) handleRedo()
      else handleUndo()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [handleUndo, handleRedo])

  const handlePageChange = (newPageIndex: number) => {
    setExpandedLineId(null)
    insertAnchorRef.current = null
    // The selection belongs to the page it was made on. Kept after a page change, Delete would remove a region of the
    // page that is no longer on screen. (Continuing from the bookmark does not come here: it selects a line itself.)
    if (newPageIndex !== currentPageIndex) {
      setSelectedZoneId(null)
      setSelectedLineId(null)
    }
    setCurrentPageIndex(newPageIndex)
  }

  const handleAddNewLineAt = (position: number) => {
    if (!teiDoc || !currentPage) return

    const newLine: TEILine = {
      id: crypto.randomUUID(),
      corresp: '',
      n: '', // Will be set automatically during export
      type: 'line',
      text: ''
    }

    setTeiDoc(prevDoc => ({
      ...prevDoc!,
      pages: prevDoc!.pages.map((page, pageIdx) => {
        if (pageIdx !== currentPageIndex) return page
        
        const newLines = [...page.lines]
        newLines.splice(position, 0, newLine)
        
        return {
          ...page,
          lines: newLines
        }
      })
    }))

    // Open the new line's panel by its stable id; TEITextSectionDnD scrolls
    // the expanded line into view.
    setExpandedLineId(newLine.id)
    // A manually added line is where the operator is working — anchor newly
    // drawn zones' lines right after it.
    insertAnchorRef.current = { lineId: newLine.id }
  }


  const handleDeleteLine = (line: TEILine) => {
    if (!teiDoc || !confirm(t('confirmDeleteLine'))) return

    // Close the edit form if it's open
    setExpandedLineId(null)

    setTeiDoc(prevDoc => ({
      ...prevDoc!,
      pages: prevDoc!.pages.map((page, pageIdx) =>
        pageIdx === currentPageIndex ? { ...page, lines: page.lines.filter(l => l.id !== line.id) } : page
      )
    }))
  }

  const handleUpdateLineField = (lineIndex: number, updatedLine: TEILine) => {
    if (!teiDoc) return

    setTeiDoc(prevDoc => ({
      ...prevDoc!,
      pages: prevDoc!.pages.map((page, pageIdx) => {
        if (pageIdx !== currentPageIndex) return page
        return {
          ...page,
          lines: page.lines.map((l, idx) => {
            return idx === lineIndex ? updatedLine : l
          })
        }
      })
    }))
  }

  const handleReorderLines = (newLines: TEILine[]) => {
    if (!teiDoc) return

    setTeiDoc(prevDoc => ({
      ...prevDoc!,
      pages: prevDoc!.pages.map((page, pageIdx) => {
        if (pageIdx !== currentPageIndex) return page
        return {
          ...page,
          lines: newLines
        }
      })
    }))
  }

  // --- OCR -----------------------------------------------------------------

  // Build the crop context for the current page from its <graphic>.
  const cropContextOf = useCallback((page?: TEIPage): CropContext | null => {
    if (!page?.graphic?.url) return null
    return {
      graphicUrl: page.graphic.url,
      imageSources: store.imageSources,
      graphicWidth: page.graphic.width,
      graphicHeight: page.graphic.height,
    }
  }, [store])
  const buildCropContext = useCallback(() => cropContextOf(currentPage), [cropContextOf, currentPage])

  // Set OCR'd text on the line linked to a zone, creating the line if absent.
  const handleUpsertLineForZone = useCallback((zoneId: string, text: string) => {
    setTeiDoc(prevDoc =>
      prevDoc ? upsertLineForZone(prevDoc, currentPageIndex, zoneId, text) : prevDoc,
    )
  }, [currentPageIndex, setTeiDoc])

  // Per-zone OCR: crop the selected zone, recognise it, fill its line.
  const handleRunZoneOcr = useCallback(async (zoneId: string) => {
    if (bookOcrProgress || ocr.status === 'initializing' || ocr.status === 'running') {
      showSnackbar(t('ocr.busy'), 'info')
      return
    }
    const ctx = buildCropContext()
    const zone = currentPage?.zones.find(z => z.id === zoneId)
    if (!ctx || !zone) {
      showSnackbar(t('ocr.noImage'), 'error')
      return
    }
    setOcrBusyZoneId(zoneId)
    const serial = documentSerialRef.current
    try {
      const result = await ocr.recognizeZone(zone, ctx)
      if (serial !== documentSerialRef.current) return
      if (!teiDocRef.current?.pages[currentPageIndex]?.zones.some((z) => z.id === zoneId)) {
        showSnackbar(t('ocr.zoneGone'), 'warning')
        return
      }
      // Nothing read must not take the place of the text that is there.
      if (!result.text.trim()) {
        showSnackbar(t('ocr.zoneNothing'), 'warning')
        return
      }
      handleUpsertLineForZone(zoneId, result.text.trim())
      showSnackbar(t('ocr.zoneDone'), 'success')
    } catch (e) {
      if (serial !== documentSerialRef.current) return
      showSnackbar(t('ocr.failed', { error: ocr.describeError(e) }), 'error')
    } finally {
      setOcrBusyZoneId(null)
    }
  }, [bookOcrProgress, buildCropContext, currentPage, currentPageIndex, ocr, handleUpsertLineForZone, showSnackbar, t])

  // Full-page OCR: a zone + line for each detection (in declared px), in place of
  // what the page had.
  // When only a range was read, what was read replaces what the page had
  // inside that range, in its place in the reading order (replaceRangeWithOcr);
  // the zone drawn to mark the range goes too. Lines the engine could not
  // place come in as lines without a zone.
  const handleApplyPageOcr = useCallback((detections: OcrDetection[], rangeZoneId?: string, attrs?: OcrLineAttrs, picked?: PickedLine[]) => {
    const doc = teiDocRef.current
    if (!doc || !detections.length) return
    const page = doc.pages[currentPageIndex]
    const created = picked
      ? pickedZonesAndLines(page, detections, picked, undefined, attrs)
      : detectionsToZonesAndLines(detections, undefined, attrs)
    if (!created.length) return

    setLeftPanel('text')
    setSelectedZoneId(null)
    const { doc: next, lostTypes } = rangeZoneId
      ? { doc: replaceRangeWithOcr(doc, currentPageIndex, rangeZoneId, created), lostTypes: 0 }
      : replacePageWithOcr(doc, currentPageIndex, created)
    setTeiDoc(next)
    // Zones may have been removed and inserted mid-list (their numbers shift),
    // so redraw the rectangles from the document rather than patching them.
    setCanvasResyncToken(n => n + 1)

    const added = picked ? created.filter(c => !page.lines.includes(c.line)) : created
    const placed = added.filter(c => c.zone).length
    const unplaced = added.length - placed
    const done = unplaced
      ? t('ocr.pageDoneWithUnplaced', { count: placed, unplaced })
      : t('ocr.pageDone', { count: placed })
    showSnackbar(
      lostTypes ? `${done} ${t('ocr.lostTypes', { count: lostTypes })}` : done,
      unplaced || lostTypes ? 'warning' : 'success',
    )
  }, [currentPageIndex, showSnackbar, t, setTeiDoc])

  // Many pages re-read at once: each reading replaces its page, all in one edit
  // so a single undo brings the book back.
  const handleApplyBookOcr = (readings: PageReading[]) => {
    if (!teiDoc) return
    let next = teiDoc
    const lost: number[] = []
    for (const { pageIndex, detections, picked } of readings) {
      const created = picked
        ? pickedZonesAndLines(next.pages[pageIndex], detections, picked)
        : detectionsToZonesAndLines(detections)
      const replaced = replacePageWithOcr(next, pageIndex, created)
      next = replaced.doc
      if (replaced.lostTypes) lost.push(pageIndex + 1)
    }
    setSelectedZoneId(null)
    setTeiDoc(next)
    setCanvasResyncToken(n => n + 1)
    showSnackbar(
      lost.length
        ? t('ocr.bookDoneLostTypes', { count: readings.length, pages: formatPages(lost) })
        : t('ocr.bookDone', { count: readings.length }),
      lost.length ? 'warning' : 'success',
    )
  }

  // Save through the active store: a GitHub file is committed, a local folder
  // is overwritten in place, a zip / pasted document is downloaded.
  /** Whether it was saved. */
  const handleSave = async (): Promise<boolean> => {
    if (!teiDoc) return false
    if (readOnly) {
      setShowTrialSaveDialog(true)
      return false
    }
    setIsSaving(true)
    notKeptRef.current = false
    try {
      await store.save(generateTEIXML(docForSave(teiDoc)))
      setSavedDoc(teiDoc)
      setSavedEdits(edits)
      if (store.savesInPlace) {
        const done = store.kind === 'github' ? t('successfullySavedToGitHub') : t('savedToFolder')
        // The bar counts the regions of its own page only, so one left empty on another page would be forgotten.
        const left = untranscribedPages(teiDoc)
        if (left.count) showSnackbar(`${done} ${t('savedWithUntranscribed', { count: left.count, pages: formatPages(left.pages) })}`, 'warning', 10000)
        else showSnackbar(done, 'success')
      }
      return true
    } catch (error) {
      // With a dead token the sign-in is under way; without a session it is offered, and the edits are kept across it.
      if ((error as Error)?.message === 'UNAUTHORIZED') {
        setSignInGone(true)
        // When they could not be kept, that dialog is open already.
        if (!notKeptRef.current) setShowTrialSaveDialog(true)
        return false
      }
      if (error instanceof FileChangedError) {
        setKeepByHand('changed')
        return false
      }
      console.error('Error saving document:', error)
      if (store.savesInPlace) {
        showSnackbar(
          store.kind === 'github' ? t('failedToSaveToGitHub') : t('failedToSaveToFolder'),
          'error',
        )
      }
      return false
    } finally {
      setIsSaving(false)
    }
  }

  // To the top page, the book list, or the book before or after. With edits to save, the click waits for the answer; in trial
  // mode there is nothing to save to, and the usual question comes (useLeaveGuard).
  const handleLeaveBook = (e: MouseEvent, href: string, name: string) => {
    if (e.ctrlKey || e.metaKey || e.shiftKey || !unsaved || readOnly || !currentGitHubFile) return
    e.preventDefault()
    setLeavingFor({ href, name })
  }
  const goToBook = () => {
    if (!leavingFor) return
    quietly(() => localeRouter.push(leavingFor.href))
    setLeavingFor(null)
  }

  // Always-available local download of the current TEI — handy for GitHub /
  // folder documents whose primary save goes elsewhere (e.g. to grab the XML as
  // a test fixture or to inspect coordinates offline).
  const handleDownloadXML = () => {
    if (!teiDoc) return
    const name =
      localFileName ||
      currentGitHubFile?.path.split('/').pop() ||
      'document.xml'
    downloadXML(generateTEIXML(docForSave(teiDoc)), name)
    if (!store.savesInPlace) {
      setSavedDoc(teiDoc)
      setSavedEdits(edits)
    }
  }

  // Keep the edits of a GitHub file across the sign-in round trip. False when they could not be kept:
  // the user is told, and is not to be taken away.
  const keepEdits = (): boolean => {
    const base = store.kind === 'github' ? (store as GitHubDocumentStore).base : undefined
    const opened = base !== undefined && base !== openedFileRef.current?.text ? { text: base } : openedFileRef.current
    const stored =
      !!teiDoc &&
      !!currentGitHubFile &&
      !!opened &&
      storeDraft(
        { owner: currentGitHubFile.owner, repo: currentGitHubFile.repo, branch: currentGitHubFile.branch, path: currentGitHubFile.path },
        { xml: generateTEIXML(docForSave(teiDoc)), baseText: opened.text, baseSha: 'sha' in opened ? opened.sha : undefined, editor: 'ocr' },
      )
    if (!stored && unsaved) {
      notKeptRef.current = true
      setShowTrialSaveDialog(false)
      setKeepByHand('signIn')
      return false
    }
    // Readings not yet taken into the text are not kept; they are asked about as usual.
    if (stored && !hasReadings) letGo()
    return true
  }
  const handleTrialSignIn = () => {
    if (!keepEdits()) return
    signIn('github')
  }
  const keepEditsRef = useRef<() => boolean>(() => true)
  keepEditsRef.current = () => !unsaved || keepEdits()
  useEffect(() => onSignInAgain(() => keepEditsRef.current()), [])

  // Publish the current document to a GitHub repository (choose repo + path).
  const handleGitHubSave = () => {
    if (!teiDoc || !session) return
    setShowSaveToGitHubDialog(true)
  }

  const handleSaveToNewLocation = async (owner: string, repo: string, path: string, message: string) => {
    if (!teiDoc) return

    // Stay on the open branch when saving into the same repository.
    const branch = branchFor(currentBranchTarget, owner, repo)
    const xml = generateTEIXML(docForSave(teiDoc))

    try {
      const response = await fetchGitHubAPI('/api/github/files', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          owner,
          repo,
          path,
          content: xml,
          message,
          ...(branch ? { branch } : {}),
        }),
      })

      if (response.status === 401) return
      if (!response.ok) {
        // Carry GitHub's real reason up so the dialog can show it.
        const detail = await response.json().catch(() => null)
        throw new Error(detail?.error || 'Failed to save to GitHub')
      }

      // The document is now backed by this GitHub file.
      const next = new GitHubDocumentStore(
        { owner, repo, path, ...(branch ? { branch } : {}) },
        t('updateFileCommitMessage', { path }),
        xml,
      )
      setStore(next)
      setSavedDoc(teiDoc)
      setSavedEdits(edits)
      // The file just written carries the committed status; keep writing it.
      if (activeStatus) setStatusOverride({ store: next, status: activeStatus.status, changes: activeStatus.changes })
      if (activeAssign) setAssignOverride({ store: next, changes: activeAssign.changes })
      showSnackbar(t('successfullySavedToGitHub'), 'success')
    } catch (error) {
      console.error('Error saving to GitHub:', error)
      throw error
    }
  }

  // Commit the book status at once (book file + index entry, docs/plans/ocr-books.md Stage 2). It applies to the
  // whole book: pages given their own status in the page list (Stage 5b) take it too.
  const handleBookStatus = async (status: OcrBookStatus | null) => {
    if (!currentGitHubFile || !statusTarget || !session?.user.login || readOnly) return
    const forStore = store
    try {
      const { owner, repo, path, branch } = currentGitHubFile
      const change = await setFileBookStatus(owner, repo, path, status, { ...statusTarget, branch, login: session.user.login })
      setStatusOverride((prev) => ({
        store: forStore,
        status,
        // Changes made in this session, newest first; they are written with the next text save.
        changes: [...(change ? [change] : []), ...(prev?.store === forStore ? prev.changes : [])],
      }))
      showSnackbar(t('bookStatusSaved'), 'success')
    } catch (error) {
      console.error('Error setting the book status:', error)
      showSnackbar(t('bookStatusFailed', { detail: errorText(error, tBookErrors) }), 'error')
      throw error
    }
  }

  // Assign the whole book at once (book file + index entry), like the status; the change is also kept for the next text save.
  const handleBookAssignee = async (assignee: Assignee | null) => {
    if (!currentGitHubFile || !statusTarget || !session?.user.login || readOnly) return
    const forStore = store
    try {
      const { owner, repo, path, branch } = currentGitHubFile
      const written = await setFileBookAssignments(owner, repo, [path], assignee, { ...statusTarget, branch, login: session.user.login })
      const change = written[path]
      if (change) {
        setAssignOverride((prev) => ({ store: forStore, changes: [change, ...(prev?.store === forStore ? prev.changes : [])] }))
      }
      showSnackbar(t('bookAssigneeSaved'), 'success')
    } catch (error) {
      console.error('Error setting the assignee:', error)
      showSnackbar(t('bookAssigneeFailed', { detail: errorText(error, tBookErrors) }), 'error')
      throw error
    }
  }

  // The whole book's status as the selector shows it: the one status of every page, or null with `mixed` when the
  // pages differ (some were given their own status in the page list).
  const allStatusChanges = [...(activeStatus?.changes ?? []), ...(teiDoc ? headerBookStatusChanges(teiDoc.originalHeader) : [])]
  const fileStatus = activeStatus ? activeStatus.status : teiDoc ? headerBookStatus(teiDoc.originalHeader) : null
  const pageStatuses = new Set((teiDoc?.pages ?? []).map((p) => canvasStatusOf(allStatusChanges, fileStatus ?? undefined, p.id).status ?? null))
  const statusPages = new Set((teiDoc?.pages ?? []).flatMap((p, i) =>
    canvasStatusOf(allStatusChanges, fileStatus ?? undefined, p.id).status ? [i] : []))
  const bookStatusMixed = pageStatuses.size > 1
  const bookStatusShown = bookStatusMixed ? null : pageStatuses.size === 1 ? [...pageStatuses][0] : fileStatus
  const allAssignChanges = [...(activeAssign?.changes ?? []), ...(teiDoc ? headerBookAssignmentChanges(teiDoc.originalHeader) : [])]
  const pageAssignees = new Set((teiDoc?.pages ?? []).map((p) => (canvasAssignee(allAssignChanges, p.id).assignee ?? '').toLowerCase()))
  const bookAssigneeMixed = pageAssignees.size > 1

  // Without a document only the file and the settings are there to show.
  const panel: LeftPanel =
    teiDoc || leftPanel === 'settings' || leftPanel === 'account' ? leftPanel : isInitialLoadComplete ? 'file' : 'text'
  const saveLabel =
    store.kind === 'github' ? t('commitToGitHub') : store.savesInPlace ? t('saveToFolder') : t('downloadXML')

  // Where there is a book list the number of the book is enough in a narrow bar.
  const barFileName = currentGitHubFile?.path.split('/').pop() ?? ''
  const barBookName = statusTarget ? bookNameOf(barFileName) : null
  const openFile = currentGitHubFile ? (
    <>
      <span className="truncate" title={`${currentGitHubFile.repo} / ${currentGitHubFile.path}`}>
        {barBookName ? (
          <>
            <span className="@max-[55rem]:hidden">{currentGitHubFile.path.slice(0, -barFileName.length)}</span>
            {barBookName}
            <span className="@max-[55rem]:hidden">{barFileName.slice(barBookName.length)}</span>
          </>
        ) : (
          currentGitHubFile.path
        )}
      </span>
      {currentGitHubFile.branch && (
        <span
          data-testid="branch-badge"
          className="px-1.5 py-0.5 text-xs font-mono rounded-full border border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-700 dark:bg-amber-950/60 dark:text-amber-300 flex-shrink-0"
        >
          {currentGitHubFile.branch}
        </span>
      )}
    </>
  ) : (
    <span className="truncate" title={localFileName}>{localFileName || 'document.xml'}</span>
  )

  const bookListHref = currentGitHubFile
    ? booksListHref(currentGitHubFile.owner, currentGitHubFile.repo, currentGitHubFile.branch, folderOf(currentGitHubFile.path))
    : ''
  const railActive: LeftPanel = panel === 'bookOcr' ? 'ocr' : panel
  const railItems: RailItem<LeftPanel>[] = [
    ...(teiDoc
      ? [
          { id: 'text' as const, label: t('leftPanel.text'), icon: FileText },
          { id: 'ocr' as const, label: t('leftPanel.ocr'), icon: ScanText, badge: bookOcrProgress },
        ]
      : []),
    ...(teiDoc && statusTarget && currentGitHubFile
      ? [{ id: 'status' as const, label: t('leftPanel.status'), icon: AssignmentIcon }]
      : []),
    { id: 'file', label: t('leftPanel.file'), icon: FolderOpen },
    { id: 'settings', label: t('leftPanel.settings'), icon: Settings },
    { id: 'account', label: session ? t('leftPanel.account') : t('leftPanel.signIn'), icon: UserRound },
  ]

  // The button of the open panel closes it, back to the text.
  const selectPanel = (id: LeftPanel) => setLeftPanel(teiDoc && id === railActive ? 'text' : id)
  const hasOcrTabs = (teiDoc?.pages.length ?? 0) > 1
  const untranscribed = currentPage
    ? currentPage.zones.filter((z) => !currentPage.lines.some((l) => l.corresp === `#${z.id}` && l.text.trim())).length
    : 0

  const bookControls =
    statusTarget && currentGitHubFile ? (
      <div className="flex flex-col items-start gap-[var(--line-gap,0.5rem)]">
        {teiDoc && (
          <BookStatusSelect
            value={bookStatusShown}
            mixed={bookStatusMixed}
            statuses={books?.statuses}
            changed={allStatusChanges[0] ?? null}
            history={allStatusChanges}
            onChange={handleBookStatus}
            disabledReason={readOnly ? tTrial('saveDisabled') : undefined}
          />
        )}
        {teiDoc && books?.assignment && (
          <BookAssigneeSelect
            owner={currentGitHubFile.owner}
            repo={currentGitHubFile.repo}
            current={bookAssigneeMixed ? undefined : canvasAssignee(allAssignChanges, teiDoc.pages[0]?.id).assignee}
            several={bookAssigneeMixed}
            align="left"
            heading={t('bookAssignee')}
            onChange={handleBookAssignee}
            disabledReason={readOnly ? tTrial('saveDisabled') : undefined}
          />
        )}
      </div>
    ) : undefined

  return (
    <div className="flex h-screen bg-[var(--ds-surface)]">
      <EditorRail label={t('leftPanel.label')} items={railItems} active={railActive} onSelect={selectPanel} hidden={view.railHidden} labelsHidden={view.railLabelsHidden}>
        <Link href="/" title="Utsushi" onClick={(e) => handleLeaveBook(e, '/', t('topPage'))} className={`${railItemClass} [--rail-icon:2rem]`}>
          <img src="/favicon.svg" alt="Utsushi" className={`w-8 h-8 ${railIconClass}`} />
        </Link>
        {/* Back to the book list this file belongs to; /books finds the list's
            `.tei-editor.json` by looking up from the file's folder. */}
        {statusTarget && currentGitHubFile && (
          <Link
            title={t('backToBookList')}
            href={bookListHref}
            onClick={(e) => handleLeaveBook(e, bookListHref, t('backToBookList'))}
            className={`${railItemClass} [--rail-icon:2rem] text-lime-700 dark:text-lime-400 hover:bg-[var(--ds-surface-2)]`}
          >
            <span className={`w-8 h-8 flex items-center justify-center rounded-md border-2 border-current bg-white dark:bg-transparent ${railIconClass}`}>
              <LibraryBig aria-hidden className="w-5 h-5" />
            </span>
            <span className={railLabelClass}>{t('backToBookList')}</span>
          </Link>
        )}
        {teiDoc && (
          <button
            type="button"
            onClick={() => void handleSave()}
            disabled={isSaving}
            aria-label={`${saveLabel.includes(t('save')) ? saveLabel : `${t('save')}: ${saveLabel}`}${unsaved ? ` (${t('unsaved')} ${unsavedEdits})` : ''}`}
            title={readOnly ? trialSaveTitle(tTrial, !!session) : saveLabel}
            data-testid="save-button"
            className={`${railItemClass} ${saveColor(unsaved ? unsavedEdits : 0)} disabled:opacity-50 disabled:cursor-not-allowed`}
          >
            <Save aria-hidden className={`w-5 h-5 ${railIconClass}`} />
            <span className={railLabelClass}>{isSaving ? t('saving') : t('save')}</span>
            {/* The line is always there, so that the buttons below stay where they are. */}
            <span className={railNoteClass}>{unsaved ? `${t('unsaved')} ${unsavedEdits}` : '\u00a0'}</span>
            {/* Without the names there is only room for the number. */}
            {unsaved && (
              <span aria-hidden data-testid="unsaved-count" className="hidden group-data-[labels=off]/rail:block absolute top-[calc(50%+0.7rem)] text-[10px] leading-none font-medium">
                {unsavedEdits}
              </span>
            )}
          </button>
        )}
      </EditorRail>
      <div className="flex flex-col flex-1 min-w-0">
      {currentGitHubFile && (
        <TrialBanner owner={currentGitHubFile.owner} repo={currentGitHubFile.repo} access={repoAccess} />
      )}
      {bookmarkOffer && (
        <div className="flex flex-wrap items-center gap-3 px-4 py-2 text-sm border-b border-[var(--ds-border)] bg-[var(--ds-surface)]" data-testid="bookmark-offer">
          <button
            type="button"
            className="px-2.5 py-1 rounded bg-[var(--ds-primary)] text-white hover:bg-[var(--ds-primary-hover)] cursor-pointer"
            data-testid="bookmark-continue"
            onClick={() => {
              setCurrentPageIndex(bookmarkOffer.index)
              if (bookmarkOffer.bookmark.line) setSelectedLineId(bookmarkOffer.bookmark.line)
              setBookmarkOffer(null)
            }}
          >
            {t('bookmarkContinue', { page: bookmarkOffer.index + 1, date: new Date(bookmarkOffer.bookmark.at).toLocaleDateString() })}
          </button>
          <span className="text-[var(--ds-fg-muted)]">{t('bookmarkNote')}</span>
          <button type="button" className="ml-auto text-[var(--ds-fg-muted)] hover:text-[var(--ds-fg)] cursor-pointer" onClick={() => setBookmarkOffer(null)}>
            {t('bookmarkDismiss')}
          </button>
        </div>
      )}
      {staleDraft && (
        <DraftNotice
          onDownload={() => downloadXML(staleDraft.draft.xml, staleDraft.path.split('/').pop() || 'document.xml')}
          onDismiss={() => {
            removeDraft(staleDraft)
            setStaleDraft(null)
          }}
        />
      )}
      <KeepEditsDialog
        reason={keepByHand}
        onClose={() => setKeepByHand(null)}
        onDownload={handleDownloadXML}
        onSignIn={() => void signInAgain()}
      />
      {currentGitHubFile && (
        <TrialSaveDialog
          open={showTrialSaveDialog}
          onOpenChange={setShowTrialSaveDialog}
          owner={currentGitHubFile.owner}
          repo={currentGitHubFile.repo}
          access={repoAccess}
          signedIn={!!session && !signInGone}
          onSignIn={handleTrialSignIn}
          onDownload={handleDownloadXML}
        />
      )}
      <EditorIntro />

      {teiDoc && currentPage && (
        <EditorBar
          untranscribed={untranscribed}
          onUndo={handleUndo}
          onRedo={handleRedo}
          canUndo={canUndo}
          canRedo={canRedo}
          file={
            statusTarget && currentGitHubFile ? (
              <BookNeighbours book={currentGitHubFile} index={statusTarget.index} reversed={view.pageNavReversed} onLeave={handleLeaveBook}>
                {openFile}
              </BookNeighbours>
            ) : (
              openFile
            )
          }
          status={
            statusTarget && (
              <BookStatusLabel
                value={bookStatusShown}
                mixed={bookStatusMixed}
                statuses={books?.statuses}
                assignee={
                  !books?.assignment
                    ? null
                    : bookAssigneeMixed
                      ? tBooks('assigneeSeveral')
                      : canvasAssignee(allAssignChanges, teiDoc.pages[0]?.id).assignee || tBooks('assigneeNone')
                }
              />
            )
          }
          pageNav={
            <PageNav
              currentPageIndex={currentPageIndex}
              totalPages={teiDoc.pages.length}
              onPageChange={handlePageChange}
              reversed={view.pageNavReversed}
            />
          }
          isDrawing={isDrawingEnabled}
          onToggleDrawing={handleToggleDrawing}
          onDeleteZone={() => handleDeleteZone()}
          canDeleteZone={!!selectedZoneId}
        />
      )}

      {/* Main content */}
      <div
        ref={panesRef}
        style={{ '--text-width': `${view.textWidth}%`, '--text-height': `${view.textHeight}%` } as CSSProperties}
        className={`flex ${LAYOUT_CLASSES[layout].main} flex-1 min-h-0 overflow-hidden`}
      >
        {/* Left side - Text content (zones folded in: per-line OCR + an
            "untranscribed regions" list replace the old middle column) */}
        <div data-testid="text-panel" className={`${LAYOUT_CLASSES[layout].text} flex flex-col flex-none min-w-0 overflow-hidden`}>
          {hasOcrTabs && railActive === 'ocr' && (
            <div role="tablist" aria-label={t('leftPanel.ocr')} className="flex flex-none border-b border-[var(--ds-border)] bg-[var(--ds-surface)]">
              {(['ocr', 'bookOcr'] as const).map((id) => (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={panel === id}
                  data-testid={`ocr-tab-${id}`}
                  onClick={() => setLeftPanel(id)}
                  className={`flex-1 px-3 py-2 text-sm font-medium border-b-2 cursor-pointer transition-colors ${
                    panel === id
                      ? 'border-[var(--ds-primary)] bg-[var(--ds-bg)] text-[var(--ds-primary)]'
                      : 'border-transparent text-[var(--ds-fg-muted)] hover:text-[var(--ds-fg)]'
                  }`}
                >
                  {t(`ocrTabs.${id}`)}
                </button>
              ))}
            </div>
          )}
          <div className="flex flex-1 min-h-0">
          {panel === 'file' && (
            <div className="flex-1 min-w-0">
              <FilePanel
                fileName={teiDoc ? currentGitHubFile?.path ?? (localFileName || 'document.xml') : null}
                gitHubUrl={currentGitHubFile ? gitHubUrl(currentGitHubFile) : undefined}
                onDownload={handleDownloadXML}
                onSaveAs={session ? handleGitHubSave : undefined}
                onOpen={offerFile}
                onReplace={currentGitHubFile ? handleReplaceXML : undefined}
              />
            </div>
          )}
          {panel === 'status' && (
            <div className="flex-1 min-w-0 overflow-y-auto p-4 flex flex-col gap-4 bg-[var(--ds-bg)]" data-testid="status-panel">
              {bookControls}
            </div>
          )}
          {panel === 'settings' && (
            <div className="flex-1 min-w-0">
              <SettingsPanel layout={layout} onLayoutChange={changeLayout} textView={textView} view={view} />
            </div>
          )}
          {panel === 'account' && (
            <div className="flex-1 min-w-0">
              {/* Edits to a GitHub file are kept across the sign-in; those to a local one are not. */}
              <AccountPanel losesEdits={unsaved && !currentGitHubFile} onSignIn={handleTrialSignIn} />
            </div>
          )}
          {teiDoc && currentPage && (
            <>
              <div className={panel === 'ocr' ? 'flex-1 min-w-0' : 'hidden'}>
                <OcrPanel
                  key={documentSerial}
                  ocr={ocr}
                  page={currentPage}
                  pageIndex={currentPageIndex}
                  cropContext={buildCropContext()}
                  selectedZone={currentPage.zones.find(z => z.id === selectedZoneId) ?? null}
                  availableTypes={availableTypes}
                  availableSubtypes={availableSubtypes}
                  blocked={!!bookOcrProgress}
                  onApply={handleApplyPageOcr}
                  onHighlight={setPageLostZoneIds}
                  onLineHover={handleLineHover}
                />
              </div>
              {teiDoc.pages.length > 1 && (
                <div className={panel === 'bookOcr' ? 'flex-1 min-w-0' : 'hidden'}>
                  <BookOcrPanel
                    key={documentSerial}
                    ocr={ocr}
                    bookKey={currentGitHubFile ? bookmarkKey(currentGitHubFile) : `file:${localFileName || 'document.xml'}`}
                    pages={teiDoc.pages}
                    currentPageIndex={currentPageIndex}
                    onPageChange={handlePageChange}
                    statusPages={statusPages}
                    cropContextOf={cropContextOf}
                    onApply={handleApplyBookOcr}
                    onProgress={setBookOcrProgress}
                    onHasReadings={setHasReadings}
                    onHighlight={setBookLostZoneIds}
                    onLineHover={handleLineHover}
                  />
                </div>
              )}
            </>
          )}
          <div className={panel === 'text' ? 'flex-1 min-w-0' : 'hidden'}>
            <TEITextSectionDnD
              textSizeClass={TEXT_SIZE_CLASSES[textView.size]}
              spacing={textView.spacing}
              currentPage={currentPage}
              currentPageIndex={currentPageIndex}
              selectedLineId={selectedLineId}
              expandedLineId={expandedLineId}
              lineTypes={lineTypes}
              availableTypes={availableTypes}
              availableSubtypes={availableSubtypes}
              onAddNewLineAt={handleAddNewLineAt}
              onLineClick={handleLineClick}
              onUpdateLineField={handleUpdateLineField}
              onDeleteLine={handleDeleteLine}
              onReorderLines={handleReorderLines}
              setExpandedLineId={setExpandedLineId}
              onLineHover={handleLineHover}
              onRunZoneOcr={handleRunZoneOcr}
              ocrBusyZoneId={ocrBusyZoneId}
            />
          </div>
          </div>
        </div>
        <PaneSplitter
          containerRef={panesRef}
          value={view.textWidth}
          onChange={view.setTextWidth}
          className={LAYOUT_CLASSES[layout].columns}
        />
        <PaneSplitter
          containerRef={panesRef}
          direction="rows"
          value={view.textHeight}
          onChange={view.setTextHeight}
          className={LAYOUT_CLASSES[layout].rows}
        />

        {/* Right side - Image viewer. */}
        <div className={`flex-1 min-w-0 min-h-0 ${LAYOUT_CLASSES[layout].image} flex`}>
          <ImageViewer
            ref={containerRef}
            isDrawingEnabled={isDrawingEnabled}
            hasImage={!!currentPage?.graphic?.url}
          />
        </div>
      </div>
      </div>

      {/* Save to GitHub Dialog */}
      <SaveToGitHubDialog
        open={showSaveToGitHubDialog}
        onClose={() => setShowSaveToGitHubDialog(false)}
        onSave={handleSaveToNewLocation}
        fileName={localFileName || 'document.xml'}
        branchTarget={currentBranchTarget}
      />

      {/* Lets the drag through, so the window keeps getting its events */}
      {dragging && (
        <div
          data-testid="drop-overlay"
          className="fixed inset-0 z-[100] pointer-events-none flex items-center justify-center p-6 bg-blue-600/20"
        >
          <div className="rounded-lg border-2 border-dashed border-[var(--ds-primary)] bg-[var(--ds-bg)] px-8 py-6 text-center shadow-lg">
            <p className="text-lg font-medium text-[var(--ds-fg)]">{tLoad('dropHere')}</p>
            <p className="mt-1 text-sm text-[var(--ds-fg-muted)]">{tLoad('dropKinds')}</p>
          </div>
        </div>
      )}

      <LeaveBookDialog
        open={leavingFor !== null}
        current={currentGitHubFile?.path.split('/').pop() ?? ''}
        next={leavingFor?.name ?? ''}
        readings={hasReadings}
        saving={isSaving}
        onSave={async () => {
          if (await handleSave()) goToBook()
          else setLeavingFor(null)
        }}
        onDiscard={goToBook}
        onStay={() => setLeavingFor(null)}
      />

      {/* Nothing typed into the present book now would be kept. */}
      {opening && (
        <div role="status" data-testid="opening-book" className="fixed inset-0 z-[90] flex items-center justify-center bg-black/20 cursor-wait">
          <p className="rounded-lg bg-[var(--ds-bg)] px-6 py-4 text-[var(--ds-fg)] shadow-lg">{t('openingBook', { path: opening })}</p>
        </div>
      )}

      {/* Load Options Dialog */}
      <LoadOptionsDialog
        open={showSaveOptionsDialog}
        onClose={() => {
          pendingDropRef.current = null
          setShowSaveOptionsDialog(false)
        }}
        onOverwrite={handleOverwriteLoad}
        onLoadAsNew={handleLoadAsNew}
        losesWork={losesWork}
        currentFilePath={currentGitHubFile ? `${currentGitHubFile.repo}/${currentGitHubFile.path}` : undefined}
      />
    </div>
  )
}

export default function Home({ books }: { books?: EditorBooks }) {
  return (
    <Suspense fallback={<div className="flex items-center justify-center h-screen">Loading...</div>}>
      <HomeContent books={books} />
    </Suspense>
  )
}