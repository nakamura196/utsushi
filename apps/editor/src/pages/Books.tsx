// Book view for book-based modes (docs/plans/editor-modes.md, Stage 2).
//   /books?owner=&repo=          books in the repository, "add book"
//   /books?owner=&repo=&book=    pages of one book, "add pages"
// Only repositories whose .tei-editor.json says "genetic" are shown here with
// those write actions. An OCR repository with "books": {"layout": "file-per-book"}
// gets a read-only list from its index file instead (docs/plans/ocr-books.md), so
// nothing is ever written into an OCR (Toyo Bunko) repository from this page.

import { readListMemory, writeListMemory } from '@/lib/list-memory'
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { useLocale, useTranslations } from 'use-intl'
import { errorText } from '@/lib/error-text'
import { ChevronRight, Download, ExternalLink, ImagePlus, Library, Plus, Search } from 'lucide-react'
import { useSession } from '@/lib/session'
import { useSearchParams } from '@/src/navigation'
import { Link, useRouter } from '@/src/i18n/navigation'
import { SimpleHeader } from '@/components/layout/SimpleHeader'
import { booksConfigOf, resolveEditorMode, workflowStatusesOf, type BooksConfig, type EditorModeConfig } from '@/lib/editor-mode'
import { AssigneeChooser } from '@/components/books/AssigneeChooser'
import { type Assignee } from '@/lib/assignment-change'
import { listCollaborators } from '@/lib/collaborators'
import { bookmarkKey, readBookmark, readBookmarks } from '@/lib/bookmarks'
import { base64ToUtf8 } from '@/lib/base64'
import { readStatusChanges, type StatusChange } from '@/lib/status-change'
import { clickSelect } from '@/lib/workflow/selection'
import { aggregateAssignee, type AssigneeAggregate } from '@/lib/workflow/aggregate'
import { geneticAdapter, ocrAdapter } from '@/lib/workflow/adapters'
import { geneticBookmarkIndex, geneticBookmarkKey, pageNameOfPath } from '@/lib/workflow/bookmark-target'
import { compareBookNames, type BooksIndex, type BooksIndexEntry } from '@/lib/ocr-books'
import { bookAssigneeView, bookStatusView, type CanvasRow } from '@/lib/canvas-workflow'
import { downloadBlob, downloadCsv, csvFileName, canvasListCsv, geneticPagesCsv, ocrBooksCsv, type CanvasCsvRow, type GeneticPageRow } from '@/lib/books-csv'
import { CanvasTable, type CanvasListRow } from '@/components/books/CanvasTable'
import { assigneeText } from '@/lib/assignment-change'
import type { CanvasEditValues } from '@/lib/workflow/adapter'
import { useStatusLabels } from '@/lib/use-status-labels'
import {
  finishedCount,
  finishedId,
  isDefaultStatuses,
  tallyStatuses,
  statusIndexOf,
  statusStageOf,
  middleRankOf,
  type WorkflowStatus,
} from '@/lib/workflow-statuses'
import {
  countProgress,
  isValidName,
  pageDisplay,
  pagePath,
  slugify,
  summaryStatus,
  type PageSummary,
  type ProgressCounts,
} from '@/lib/books'
import {
  createBook,
  getBook,
  getPageSummary,
  listBooks,
  mapLimit,
  readBookCanvases,
  readBooksIndex,
  readFileBase64,
  setFileBookStatus,
  setFileBookStatuses,
  type BookCanvases,
  type BookDetail,
  type BookListing,
} from '@/lib/book-store'
import { fetchManifest } from '@/lib/page-image'
import { PageThumbnail } from '@/components/books/PageThumbnail'
import { AddPagesDialog } from '@/components/books/AddPagesDialog'
import { isReadOnly, useRepoAccess } from '@/lib/repo-access'
import { TrialBanner } from '@/components/TrialBanner'
import { latestStatusChange, StatusChangeLabel } from '@/components/books/StatusChangeLabel'
import { middleTone } from '@/components/books/status-tones'
import { StatusBadge } from '@/components/books/StatusBadge'
import { StatusHistoryButton } from '@/components/books/StatusHistoryButton'
import { BulkStatus } from '@/components/books/BulkStatus'
import { StatusPicker } from '@/components/books/StatusPicker'
import { STICKY_HEAD, StickyHeadTable } from '@/components/books/StickyHeadTable'
import { useLastCommits, type LastCommitState } from '@/lib/last-commits'
import { formatWhen, useNow } from '@/lib/relative-time'

const inputClass =
  'w-full px-2 py-1.5 text-sm border border-[var(--ds-border)] rounded bg-[var(--ds-bg)] text-[var(--ds-fg)] placeholder:text-[var(--ds-fg-muted)] placeholder:opacity-70'
const buttonClass =
  'px-3 py-1.5 text-sm rounded bg-[var(--ds-primary)] text-white hover:bg-[var(--ds-primary-hover)] disabled:opacity-50 cursor-pointer disabled:cursor-not-allowed'
const subtleButton =
  'px-3 py-1.5 text-sm rounded border border-[var(--ds-border)] hover:bg-[var(--ds-surface)] cursor-pointer disabled:opacity-50'

/** `folder`: the folder holding the `.tei-editor.json` of the list (docs/plans/editor-modes.md, "Per-folder configuration"). */
export const booksHref = (owner: string, repo: string, book?: string, branch?: string, folder?: string) => {
  const q = new URLSearchParams({ owner, repo })
  if (branch) q.set('branch', branch)
  if (folder && !book) q.set('folder', folder)
  if (book) q.set('book', book)
  return `/books?${q.toString()}`
}
/** The canvas list of one OCR book (the book file's path). */
export const canvasListHref = (owner: string, repo: string, file: string, branch?: string) => {
  const q = new URLSearchParams({ owner, repo, file })
  if (branch) q.set('branch', branch)
  return `/books?${q.toString()}`
}
const dirOf = (path: string) => (path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '')
const githubHref = (owner: string, repo: string, branch?: string) => {
  const q = new URLSearchParams({ owner, repo })
  if (branch) q.set('branch', branch)
  return `/github?${q.toString()}`
}
const editorHref = (owner: string, repo: string, path: string, branch?: string) => {
  const q = new URLSearchParams({ gh_owner: owner, gh_repo: repo, gh_path: path })
  if (branch) q.set('gh_branch', branch)
  return `/editor?${q.toString()}`
}
/** The same link with the site address and the language, for a file that leaves this page (the CSV). */
const absoluteEditorUrl = (locale: string, owner: string, repo: string, path: string, branch?: string) =>
  `${window.location.origin}/${locale}${editorHref(owner, repo, path, branch)}`

function CsvButton({ onClick, disabled, title }: { onClick: () => void; disabled?: boolean; title?: string }) {
  const t = useTranslations('Books')
  return (
    <button type="button" className={`${subtleButton} inline-flex items-center gap-1.5`} onClick={onClick} disabled={disabled} title={title} data-testid="books-download-csv">
      <Download aria-hidden className="w-4 h-4" />
      {t('downloadCsv')}
    </button>
  )
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen flex flex-col bg-[var(--ds-bg)]">
      <SimpleHeader />
      <main className="flex-1 w-full max-w-5xl mx-auto px-4 py-4 flex flex-col gap-4">{children}</main>
    </div>
  )
}

function ErrorBox({ message, onRetry }: { message: string; onRetry?: () => void }) {
  const t = useTranslations('Books')
  return (
    <div role="alert" className="p-3 rounded border border-red-300 bg-red-50 text-red-800 text-sm flex items-center gap-3">
      <span className="flex-1 break-words">{message}</span>
      {onRetry && (
        <button type="button" className={subtleButton} onClick={onRetry}>
          {t('retry')}
        </button>
      )}
    </div>
  )
}

export default function Books() {
  const t = useTranslations('Books')
  const te = useTranslations('BookErrors')
  const searchParams = useSearchParams()
  const { status } = useSession()
  const owner = searchParams.get('owner') ?? ''
  const repo = searchParams.get('repo') ?? ''
  const book = searchParams.get('book') ?? ''
  // An OCR book (one TEI file): its canvas list (Stage 5b).
  const file = (searchParams.get('file') ?? '').replace(/^\/+/, '')
  const branch = (searchParams.get('branch') || searchParams.get('gh_branch') || '').trim() || undefined
  // Where to look for `.tei-editor.json`: a book's own folder (a book name is its folder's path), else `folder`.
  const folder = book || (file ? dirOf(file) : (searchParams.get('folder') ?? '').replace(/^\/+|\/+$/g, ''))
  const [mode, setMode] = useState<{ key: string; config?: EditorModeConfig; error?: string } | null>(null)
  const [attempt, setAttempt] = useState(0)
  const key = `${owner}/${repo}@${branch ?? ''}:${folder}`
  // Trial mode (docs/plans/public-trial.md, C).
  const repoAccess = useRepoAccess(owner, repo)
  const trialBanner = <TrialBanner owner={owner} repo={repo} access={repoAccess} className="rounded border" />

  useEffect(() => {
    // Signed out, public repositories are read straight from GitHub (docs/plans/public-trial.md, B).
    if (status === 'loading' || !owner || !repo) return
    let cancelled = false
    resolveEditorMode(owner, repo, undefined, branch, folder).then(
      (config) => !cancelled && setMode({ key, config }),
      (e) => !cancelled && setMode({ key, error: errorText(e, te) }),
    )
    return () => {
      cancelled = true
    }
  }, [status, owner, repo, branch, folder, key, attempt, te])

  if (!owner || !repo) {
    return (
      <Shell>
        <p>{t('noRepository')}</p>
        <Link href="/github" className="text-[var(--ds-primary)] underline">
          {t('backToGitHub')}
        </Link>
      </Shell>
    )
  }
  if (status === 'loading') return <Shell>{t('loading')}</Shell>
  if (!mode || mode.key !== key) return <Shell>{t('loading')}</Shell>
  if (mode.error) {
    return (
      <Shell>
        <ErrorBox message={mode.error} onRetry={() => setAttempt((n) => n + 1)} />
      </Shell>
    )
  }
  const booksConfig = mode.config ? booksConfigOf(mode.config) : null
  // The status list of the same `.tei-editor.json` that decided the list (docs/plans/workflow-status.md).
  const statuses = workflowStatusesOf(mode.config)
  if (!booksConfig) {
    return (
      <Shell>
        <p>{t('notBookRepository', { repo: `${owner}/${repo}${branch ? `@${branch}` : ''}` })}</p>
        <Link href={githubHref(owner, repo, branch)} className="text-[var(--ds-primary)] underline">
          {t('backToGitHub')}
        </Link>
      </Shell>
    )
  }
  if (booksConfig.layout === 'file-per-book') {
    return (
      <Shell>
        {trialBanner}
        {file ? (
          <FileCanvasList owner={owner} repo={repo} branch={branch} file={file} config={booksConfig} statuses={statuses} assignment={mode.config?.assignment === true} />
        ) : (
          <FileBookList owner={owner} repo={repo} branch={branch} config={booksConfig} statuses={statuses} assignment={mode.config?.assignment === true} />
        )}
      </Shell>
    )
  }
  return (
    <Shell>
      {trialBanner}
      {book ? (
        <BookPage owner={owner} repo={repo} branch={branch} name={book} folder={booksConfig.root} statuses={statuses} assignment={mode.config?.assignment === true} />
      ) : (
        <GeneticBookList owner={owner} repo={repo} branch={branch} root={booksConfig.root} statuses={statuses} assignment={mode.config?.assignment === true} />
      )}
    </Shell>
  )
}

function Breadcrumbs({ owner, repo, branch, book, folder }: { owner: string; repo: string; branch?: string; book?: string; folder?: string }) {
  const t = useTranslations('Books')
  return (
    <nav aria-label="breadcrumb" className="text-xs text-[var(--ds-fg-muted)] flex flex-wrap items-center gap-1">
      <Link href={githubHref(owner, repo, branch)} className="hover:underline">
        {owner}/{repo}
      </Link>
      {branch && (
        <span
          className="inline-flex items-center px-1.5 py-0.5 text-[11px] font-mono rounded-full border border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-700 dark:bg-amber-950/60 dark:text-amber-300"
          data-testid="books-branch-badge"
        >
          {branch}
        </span>
      )}
      <ChevronRight aria-hidden className="w-3 h-3" />
      {book ? (
        <>
          <Link href={booksHref(owner, repo, undefined, branch, folder)} className="hover:underline">
            {t('books')}
          </Link>
          <ChevronRight aria-hidden className="w-3 h-3" />
          <span className="text-[var(--ds-fg)]">{book}</span>
        </>
      ) : (
        <span className="text-[var(--ds-fg)]">{t('books')}</span>
      )}
    </nav>
  )
}

/** A friendly panel for "nothing here yet": an icon, one sentence, the next step. */
function EmptyState({
  icon,
  title,
  body,
  steps,
  action,
}: {
  icon: React.ReactNode
  title: string
  body: string
  steps?: string[]
  action?: React.ReactNode
}) {
  return (
    <div className="flex flex-col items-center text-center gap-3 px-6 py-12 rounded-xl border border-dashed border-[var(--ds-border)] bg-[var(--ds-surface)]">
      <div className="w-14 h-14 rounded-full flex items-center justify-center bg-[var(--ds-bg)] text-[var(--ds-primary)]">{icon}</div>
      <h2 className="text-lg font-semibold">{title}</h2>
      <p className="max-w-lg text-sm text-balance text-[var(--ds-fg-muted)]">{body}</p>
      {steps && (
        <ol className="flex flex-col sm:flex-row gap-2 sm:gap-4 text-sm text-left my-1">
          {steps.map((step, i) => (
            <li key={i} className="flex items-center gap-2">
              <span className="w-6 h-6 shrink-0 rounded-full bg-[var(--ds-primary)] text-white text-xs flex items-center justify-center">{i + 1}</span>
              <span>{step}</span>
            </li>
          ))}
        </ol>
      )}
      {action}
    </div>
  )
}

const cardClass =
  'group block h-full rounded-lg border border-[var(--ds-border)] bg-[var(--ds-bg)] overflow-hidden transition hover:shadow-md hover:border-[var(--ds-primary)] focus-visible:outline-2 focus-visible:outline-[var(--ds-primary)]'

const MAX_LIST_SUMMARY_PAGES = 200

/** One segment per status after the first (the first is "nothing done yet"): the last green, the ones between in `middleTone` colours. */
function ProgressBar({
  progress,
  statuses,
  total = progress.total,
  compact = false,
}: {
  progress: ProgressCounts
  statuses: readonly WorkflowStatus[]
  /** The width of the whole bar; defaults to the tallied total. */
  total?: number
  compact?: boolean
}) {
  const last = statuses.length - 1
  return (
    <div
      className={`w-full rounded-full overflow-hidden bg-[var(--ds-surface)] border border-[var(--ds-border)] flex ${compact ? 'h-1.5' : 'h-2.5'}`}
      role="progressbar"
      aria-valuenow={progress.percent}
      aria-valuemin={0}
      aria-valuemax={100}
    >
      {/* Finished first, then the stages before it, nearest first, so the bar reads as the way to "done". */}
      {statuses
        .map((s, i) => ({ s, i }))
        .filter(({ i }) => i > 0 || last === 0)
        .reverse()
        .map(({ s, i }) => {
          const pct = total > 0 ? ((progress.byId[s.id] ?? 0) / total) * 100 : 0
          if (pct <= 0) return null
          const colour = i === last ? 'bg-emerald-500' : middleTone(i - 1).bar
          return <div key={s.id} className={`${colour} h-full transition-all`} style={{ width: `${pct}%` }} data-progress-status={s.id} />
        })}
    </div>
  )
}

/** The texts about progress, for the default list (the messages that always existed) or a list of the repository's own. */
function useProgressTexts(statuses: readonly WorkflowStatus[]) {
  const t = useTranslations('Books')
  const labels = useStatusLabels(statuses)
  const isDefault = isDefaultStatuses(statuses)
  const finishedLabel = labels.label(finishedId(statuses))
  return {
    labels,
    pages: (p: ProgressCounts, total = p.total) =>
      isDefault
        ? t('progressSummary', { done: p.finished, total, percent: p.percent })
        : t('progressSummaryStage', { label: finishedLabel, done: p.finished, total, percent: p.percent }),
    books: (p: ProgressCounts) =>
      isDefault
        ? t('bookProgressSummary', { done: p.finished, total: p.total, percent: p.percent })
        : t('bookProgressSummaryStage', { label: finishedLabel, done: p.finished, total: p.total, percent: p.percent }),
    short: (p: ProgressCounts, total: number) =>
      isDefault ? t('progressShort', { done: p.finished, total }) : t('progressShortStage', { label: finishedLabel, done: p.finished, total }),
    breakdown: (p: ProgressCounts) =>
      isDefault
        ? t('progressBreakdown', { done: p.byId.done, inProgress: p.byId['in-progress'], todo: p.byId.todo })
        : [
            ...statuses.map((s) => `${labels.label(s.id)} ${p.byId[s.id] ?? 0}`),
            ...(p.unset > 0 ? [`${t('statusUnset')} ${p.unset}`] : []),
            ...(p.unknown > 0 ? [`${t('statusUnknown')} ${p.unknown}`] : []),
          ].join(' · '),
  }
}

// ------------------------------------------------------------------ book list (one component, both layouts)

/** One row of the book list, whatever the layout: the data wrappers below build it, `BookListView` shows it. */
interface BookRowModel {
  /** The book's id as shown (shelf number / folder name); unique in the list. */
  name: string
  title: string
  /** A second line under the title (holder, shelfmark), when there is one. */
  subtitle?: string
  pages: number
  /** One status or the counts; null while the pages are still being read. */
  status: ReturnType<typeof bookStatusView> | null
  statusAt?: string
  statusBy?: string
  assignee: ReturnType<typeof bookAssigneeView>
  /** The canvas list of the book. */
  openHref: string
  editorHref: string
  /** 'editor': the book's name opens the editor and a small link opens the canvas list (OCR, as before Stage 5). */
  nameOpens?: 'editor'
  resume?: { href: string; page: number; at: string }
  /** A small cover image (genetic layouts have one). */
  cover?: ReactNode
  /** Who set the status marked `credit`, per status (OCR index). */
  stages?: Record<string, { by?: string; at?: string }>
  /** The repository path whose last commit is shown: the book's file (OCR) or folder (genetic). */
  commitPath?: string
}

const assigneeNamesOf = (v: ReturnType<typeof bookAssigneeView>) => (v.kind === 'one' ? [v.name] : v.kind === 'several' ? v.names : [])

/** 'all', 'unset' (no status), '__unknown' (a status not in the list), or a status id of the list. */
type FileBookFilter = string
const UNKNOWN_FILTER = '__unknown'

/** Who saved the file last, and when under it; "…" until asked, "—" when there is none. */
function LastCommitCell({ state, paused }: { state: LastCommitState | undefined; paused?: boolean }) {
  const t = useTranslations('Books')
  const locale = useLocale()
  const now = useNow()
  const muted = 'text-[11px] text-[var(--ds-fg-muted)]'
  if (state === undefined && paused) return <span className={muted} title={t('lastCommitPaused')} data-testid="last-commit-paused">—</span>
  if (state === undefined) return <span className={muted} aria-label={t('progressLoading')}>…</span>
  if (state === null) return <span className={muted}>—</span>
  if (state === 'error') return <span className={muted} title={t('lastCommitError')}>—</span>
  const { short, full } = formatWhen(state.at, locale, now)
  return (
    <span
      className={`inline-flex flex-col items-start min-w-0 max-w-full ${muted}`}
      title={state.by ? t('lastCommitByAt', { by: state.by, at: full }) : full}
      data-testid="last-commit"
    >
      {state.by && <span className="max-w-full truncate font-medium">{state.by}</span>}
      <time dateTime={state.at} className="whitespace-nowrap tabular-nums">
        {short}
      </time>
    </span>
  )
}

function BookListView({
  owner,
  repo,
  branch,
  statuses,
  assignment,
  rows,
  overview,
  showCredit,
  onAssign,
  onCsv,
  onDownload,
  onStatus,
  onStatuses,
  onHistory,
  csvDisabled = false,
  csvTitle,
  actions,
  footer,
}: {
  owner: string
  repo: string
  branch?: string
  statuses: readonly WorkflowStatus[]
  /** `"assignment": true` in the config: the assignee column, filter and bulk assignment (docs/plans/workflow-status.md (c)). */
  assignment: boolean
  rows: readonly BookRowModel[]
  /** A replacement for the default summary line and bar (the book-level tally). */
  overview?: ReactNode
  /** Show the column of who set the `credit` status (needs `stages` on the rows). */
  showCredit: boolean
  /** Assign whole books in ONE commit; returns the names of the books that really changed. */
  onAssign: (names: string[], assignee: Assignee | null, login: string) => Promise<string[]>
  /** The CSV of the rows on screen (their names, in order). */
  onCsv: (names: string[]) => void
  /** Save the files of these books; without it there is no such button. */
  onDownload?: (names: string[], onProgress: (done: number, total: number) => void) => Promise<void>
  /** Set the status of a whole book; without it the list only shows it. */
  onStatus?: (name: string, status: string | null, login: string) => Promise<void>
  /** The same for several books at once: how many were changed, and how many left because their pages differ. */
  onStatuses?: (names: string[], status: string | null, login: string) => Promise<{ changed: number; mixed: number }>
  /** The status changes of a book, newest first, read when asked for. */
  onHistory?: (name: string) => Promise<StatusChange[]>
  csvDisabled?: boolean
  csvTitle?: string
  actions?: ReactNode
  footer?: ReactNode
}) {
  const t = useTranslations('Books')
  const te2 = useTranslations('BookErrors')
  const { data: session } = useSession()
  const login = session?.user?.login
  const readOnly = isReadOnly(useRepoAccess(owner, repo))
  const [assigneeFilter, setAssigneeFilter] = useState('')
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set())
  const [assigning, setAssigning] = useState(false)
  const [assignNote, setAssignNote] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null)
  const [collaborators, setCollaborators] = useState<string[]>([])
  const canAssign = assignment && !!login && !readOnly
  const canSelect = canAssign || !!onDownload
  const [downloading, setDownloading] = useState<{ done: number; total: number } | null>(null)
  const [downloadError, setDownloadError] = useState<string | null>(null)
  useEffect(() => {
    let cancelled = false
    if (canAssign) void listCollaborators(owner, repo).then((c) => !cancelled && setCollaborators(c))
    return () => {
      cancelled = true
    }
  }, [canAssign, owner, repo])
  const text = useProgressTexts(statuses)
  const statusLabel = text.labels.label
  // Several states can be chosen at once (any of them matches); none chosen = every book.
  // The choice and the place in the list are still there after a book was opened.
  const listKey = [owner, repo, branch ?? ''].join('/')
  const [filters, setFilters] = useState<ReadonlySet<FileBookFilter>>(() => new Set(readListMemory(listKey).filters))
  const changeFilters = (next: ReadonlySet<FileBookFilter>) => {
    setFilters(next)
    writeListMemory(listKey, { filters: [...next] })
  }
  useEffect(() => {
    const { scroll } = readListMemory(listKey)
    if (scroll) window.scrollTo({ top: scroll })
    let timer: number | undefined
    const save = () => {
      window.clearTimeout(timer)
      timer = window.setTimeout(() => writeListMemory(listKey, { scroll: window.scrollY }), 150)
    }
    window.addEventListener('scroll', save, { passive: true })
    return () => {
      window.clearTimeout(timer)
      window.removeEventListener('scroll', save)
    }
  }, [listKey])
  const [query, setQuery] = useState('')
  const [sort, setSort] = useState<'shelf' | 'changed'>('shelf')
  // The status marked `credit` in the config: the list shows who set it last, and can be filtered by that person.
  const creditStatus = showCredit ? statuses.find((s) => s.credit) : undefined
  const [person, setPerson] = useState('')

  // A book whose canvases have different statuses is counted apart ("mixed"): it is neither done nor not started.
  const counts = useMemo(() => {
    const views = rows.map((r) => r.status).filter((v): v is NonNullable<typeof v> => v !== null)
    const tally = tallyStatuses(views.flatMap((v) => (v.kind === 'one' ? [v.status] : [])), statuses)
    const mixed = views.filter((v) => v.kind === 'mixed').length
    const total = tally.total + mixed
    const finished = finishedCount(tally, statuses)
    return { ...tally, total, mixed, finished, percent: total > 0 ? Math.round((finished / total) * 100) : 0 }
  }, [rows, statuses])
  // Does a book have a canvas in this state? (one status for the whole book, or some canvases among several)
  const matchesStatus = useCallback(
    (r: BookRowModel, f: string) => {
      const v = r.status
      if (!v) return false
      if (v.kind === 'one') return f === 'unset' ? !v.status : f === UNKNOWN_FILTER ? !!v.status && statusIndexOf(statuses, v.status) < 0 : v.status === f
      if (f === 'unset') return v.unset > 0
      if (f === UNKNOWN_FILTER) return Object.keys(v.counts).some((id) => statusIndexOf(statuses, id) < 0)
      return (v.counts[f] ?? 0) > 0
    },
    [statuses],
  )
  const people = useMemo(() => {
    if (!creditStatus) return []
    const set = new Set<string>()
    for (const r of rows) {
      const by = r.stages?.[creditStatus.id]?.by
      if (by) set.add(by)
    }
    return [...set].sort((a, b) => a.localeCompare(b))
  }, [rows, creditStatus])
  const assignees = useMemo(() => {
    if (!assignment) return []
    return [...new Set(rows.flatMap((r) => assigneeNamesOf(r.assignee)))].sort((a, b) => a.localeCompare(b))
  }, [rows, assignment])
  const visible = useMemo(() => {
    const q = query.trim().toLowerCase()
    const matched = rows.filter((r) => {
      if (assignment && assigneeFilter) {
        const names = assigneeNamesOf(r.assignee)
        if (assigneeFilter === '__none' ? names.length > 0 : !names.some((n) => n === assigneeFilter)) return false
      }
      if (creditStatus && person && r.stages?.[creditStatus.id]?.by !== person) return false
      if (filters.size > 0 && ![...filters].some((f) => matchesStatus(r, f))) return false
      return !q || r.name.toLowerCase().includes(q) || r.title.toLowerCase().includes(q)
    })
    if (sort === 'changed') {
      // Most recent status change first; books never changed keep shelf order at the end.
      const at = (r: BookRowModel) => (r.statusAt ? Date.parse(r.statusAt) || 0 : 0)
      return [...matched].sort((a, b) => at(b) - at(a))
    }
    return matched
  }, [rows, filters, query, sort, creditStatus, person, assignment, assigneeFilter, matchesStatus])
  const hasCover = rows.some((r) => r.cover)

  // "Last commit": asked from GitHub only for the rows on screen once scrolling stops (lib/last-commits.ts).
  const { commits, show: showCommits, paused: commitsPaused } = useLastCommits(owner, repo, branch)
  const tbodyRef = useRef<HTMLTableSectionElement>(null)
  useEffect(() => {
    const body = tbodyRef.current
    if (!body || typeof IntersectionObserver === 'undefined') return
    const onScreen = new Set<string>()
    const observer = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          const path = (e.target as HTMLElement).dataset.commitPath
          if (!path) continue
          if (e.isIntersecting) onScreen.add(path)
          else onScreen.delete(path)
        }
        showCommits(onScreen)
      },
      { rootMargin: '200px 0px' },
    )
    body.querySelectorAll('tr[data-commit-path]').forEach((tr) => observer.observe(tr))
    return () => observer.disconnect()
  }, [visible, showCommits])

  // Assign the selected books in ONE commit.
  const assignSelected = async (assignee: Assignee | null) => {
    if (!login) return
    const names = visible.filter((r) => selected.has(r.name)).map((r) => r.name)
    if (names.length === 0) return
    setAssigning(true)
    setAssignNote(null)
    try {
      const done = await onAssign(names, assignee, login)
      setSelected(new Set())
      const who = assignee?.login ?? assignee?.name ?? ''
      setAssignNote({
        kind: 'ok',
        text: done.length === 0 ? t('assigneeUnchanged') : assignee ? t('assigneeSaved', { count: done.length, who }) : t('assigneeClearedSaved', { count: done.length }),
      })
    } catch (error) {
      setAssignNote({ kind: 'error', text: t('assigneeFailed', { detail: errorText(error, te2) }) })
      throw error
    } finally {
      setAssigning(false)
    }
  }
  const pickStatus = async (name: string, status: string | null) => {
    if (!onStatus || !login) return
    setAssignNote(null)
    try {
      await onStatus(name, status, login)
      setAssignNote({ kind: 'ok', text: t('bookStatusSaved', { name, status: statusLabel(status) }) })
    } catch (error) {
      setAssignNote({ kind: 'error', text: t('bookStatusFailed', { name, detail: errorText(error, te2) }) })
    }
  }
  const changeSelected = async (status: string | null) => {
    if (!onStatuses || !login) return
    const names = visible.filter((r) => selected.has(r.name)).map((r) => r.name)
    const values = { count: names.length, status: statusLabel(status) }
    if (names.length === 0 || !confirm(t('confirmStatuses', values))) return
    setAssigning(true)
    setAssignNote(null)
    try {
      const { changed, mixed } = await onStatuses(names, status, login)
      setSelected(new Set())
      setAssignNote({ kind: 'ok', text: [t('statusesSaved', { ...values, count: changed }), mixed && t('statusesMixed', { count: mixed })].filter(Boolean).join(' ') })
    } catch (error) {
      setAssignNote({ kind: 'error', text: t('statusesFailed', { detail: errorText(error, te2) }) })
    } finally {
      setAssigning(false)
    }
  }
  // The chosen books that are on screen, as for the assignment.
  const downloadSelected = async () => {
    if (!onDownload) return
    const names = visible.filter((r) => selected.has(r.name)).map((r) => r.name)
    setDownloadError(null)
    setDownloading({ done: 0, total: names.length })
    try {
      await onDownload(names, (done, total) => setDownloading({ done, total }))
    } catch (error) {
      setDownloadError(t('downloadXmlFailed', { detail: errorText(error, te2) }))
    } finally {
      setDownloading(null)
    }
  }
  const visibleNames = visible.map((r) => r.name)
  const [anchor, setAnchor] = useState<string | null>(null)
  // Shift takes in the books between the last box and this one, as in the page list.
  const tick = (name: string, checked: boolean, shift: boolean) => {
    const r = clickSelect(selected, anchor, visibleNames, name, checked, shift)
    setSelected(r.selected)
    setAnchor(r.anchor)
  }
  const allShownSelected = visibleNames.length > 0 && visibleNames.every((n) => selected.has(n))
  const selectedShown = visibleNames.filter((n) => selected.has(n)).length
  // Also those chosen before the list was narrowed down and no longer on screen.
  const clearButton = (
    <button
      type="button"
      className={`${subtleButton} ml-auto disabled:cursor-not-allowed`}
      onClick={() => {
        setSelected(new Set())
        setAnchor(null)
      }}
      disabled={selected.size === 0}
      title={t('clearAllTicksHint')}
      data-testid="file-books-clear"
    >
      {t('clearAllTicks')}
    </button>
  )

  return (
    <>
      <section
        className="rounded-lg border border-[var(--ds-border)] bg-[var(--ds-bg)] px-4 py-3 flex flex-col gap-2.5"
        data-testid="file-books-progress"
      >
        {overview ?? (
          <>
            <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 text-sm">
              <span className="font-medium">{text.books(counts)}</span>
            </div>
            <ProgressBar progress={counts} statuses={statuses} />
          </>
        )}
        <div className="flex flex-wrap items-center gap-1.5 text-xs" role="group" aria-label={t('filterAll')}>
          {['all', 'unset', ...statuses.map((s) => s.id), ...(rows.some((r) => matchesStatus(r, UNKNOWN_FILTER)) ? [UNKNOWN_FILTER] : [])].map((f) => {
            const active = f === 'all' ? filters.size === 0 : filters.has(f)
            const count = f === 'all' ? rows.length : rows.filter((r) => matchesStatus(r, f)).length
            return (
              <button
                key={f}
                type="button"
                onClick={() => {
                  const next = new Set(f === 'all' ? [] : filters)
                  if (f !== 'all' && !next.delete(f)) next.add(f)
                  changeFilters(next)
                }}
                aria-pressed={active}
                data-filter={f === UNKNOWN_FILTER ? 'unknown' : f}
                className={`px-2.5 py-1 rounded-full border cursor-pointer transition ${
                  active
                    ? 'bg-[var(--ds-primary)] text-white border-[var(--ds-primary)]'
                    : 'border-[var(--ds-border)] text-[var(--ds-fg-muted)] hover:bg-[var(--ds-surface)]'
                }`}
              >
                {f === 'all' ? t('filterAll') : f === UNKNOWN_FILTER ? t('statusUnknown') : statusLabel(f === 'unset' ? null : f)} ({count})
              </button>
            )
          })}
        </div>
      </section>
      <div className="flex flex-wrap items-center gap-3">
        <label className="relative block w-full max-w-sm">
          <span className="sr-only">{t('searchBooks')}</span>
          <Search aria-hidden className="w-4 h-4 absolute left-2 top-1/2 -translate-y-1/2 text-[var(--ds-fg-muted)]" />
          <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t('searchBooks')} className={`${inputClass} pl-8`} />
        </label>
        <label className="flex items-center gap-1.5 text-xs text-[var(--ds-fg-muted)]">
          {t('sortBy')}
          <select
            value={sort}
            onChange={(e) => setSort(e.target.value as 'shelf' | 'changed')}
            className="rounded border border-[var(--ds-border)] bg-[var(--ds-bg)] px-2 py-1 text-xs text-[var(--ds-fg)]"
            data-testid="file-books-sort"
          >
            <option value="shelf">{t('sortShelf')}</option>
            <option value="changed">{t('sortStatusChanged')}</option>
          </select>
        </label>
        {creditStatus && (
          <label className="flex items-center gap-1.5 text-xs text-[var(--ds-fg-muted)]">
            {t('creditPerson', { status: statusLabel(creditStatus.id) })}
            <select
              value={person}
              onChange={(e) => setPerson(e.target.value)}
              className="rounded border border-[var(--ds-border)] bg-[var(--ds-bg)] px-2 py-1 text-xs text-[var(--ds-fg)]"
              data-testid="file-books-credit-filter"
            >
              <option value="">{t('creditPersonAll')}</option>
              {people.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
          </label>
        )}
        {assignment && (
          <label className="flex items-center gap-1.5 text-xs text-[var(--ds-fg-muted)]">
            {t('assignee')}
            <select
              value={assigneeFilter}
              onChange={(e) => setAssigneeFilter(e.target.value)}
              className="rounded border border-[var(--ds-border)] bg-[var(--ds-bg)] px-2 py-1 text-xs text-[var(--ds-fg)]"
              data-testid="file-books-assignee-filter"
            >
              <option value="">{t('assigneeFilterAll')}</option>
              <option value="__none">{t('assigneeFilterNone')}</option>
              {assignees.map((a) => (
                <option key={a} value={a}>
                  {a}
                </option>
              ))}
            </select>
          </label>
        )}
        <span className="ml-auto flex flex-wrap items-center gap-2">
          {onDownload && (
            <button
              type="button"
              className={`${subtleButton} inline-flex items-center gap-1.5 disabled:cursor-not-allowed`}
              onClick={downloadSelected}
              disabled={selectedShown === 0 || downloading !== null}
              title={selectedShown === 0 ? t('downloadXmlHint') : undefined}
              data-testid="books-download-xml"
            >
              <Download aria-hidden className="w-4 h-4" />
              {downloading ? t('downloadXmlBusy', downloading) : t('downloadXml', { count: selectedShown })}
            </button>
          )}
          <CsvButton onClick={() => onCsv(visibleNames)} disabled={visible.length === 0 || csvDisabled} title={csvTitle} />
          {actions}
        </span>
      </div>
      {downloadError && (
        <p className="text-sm text-red-600" role="alert" data-testid="books-download-error">
          {downloadError}
        </p>
      )}
      {canAssign && (
        <div className="flex flex-wrap items-center gap-3 rounded border border-[var(--ds-border)] bg-[var(--ds-surface)] px-3 py-2" data-testid="file-books-assign-bar">
          <span className="text-sm" data-testid="file-books-selected-count">{t('selectedCount', { count: selectedShown })}</span>
          <AssigneeChooser collaborators={collaborators} busy={assigning} applyLabel={t('assignSelected', { count: selectedShown })} onApply={assignSelected} />
          {onStatuses && (
            <BulkStatus statuses={statuses} count={selectedShown} busy={assigning} onApply={changeSelected} />
          )}
          {clearButton}
        </div>
      )}
      {assignNote && (
        <p className={`text-sm ${assignNote.kind === 'error' ? 'text-red-600' : 'text-[var(--ds-fg-muted)]'}`} role="status" data-testid="file-books-assign-note">
          {assignNote.text}
        </p>
      )}
      {canSelect && (
        <div className="flex flex-wrap items-center gap-3">
          <p className="text-xs text-[var(--ds-fg-muted)]">{canAssign && t('selectBooksFirst')} {t('selectRangeHint')}</p>
          {!canAssign && clearButton}
        </div>
      )}
      {visible.length === 0 ? (
        <p className="text-sm text-[var(--ds-fg-muted)]">{t('noMatchingBooks')}</p>
      ) : (
        <StickyHeadTable>
          <table className="w-full text-sm" data-testid="file-books-table">
            <thead className={`${STICKY_HEAD} text-xs text-[var(--ds-fg-muted)] text-left`}>
              <tr>
                {canSelect && (
                  <th className="px-3 py-2 w-8">
                    <input
                      type="checkbox"
                      aria-label={t('selectAllShown')}
                      checked={allShownSelected}
                      onChange={(e) => setSelected(e.target.checked ? new Set([...selected, ...visibleNames]) : new Set([...selected].filter((n) => !visibleNames.includes(n))))}
                      data-testid="file-books-select-all"
                    />
                  </th>
                )}
                <th className="px-3 py-2 font-medium whitespace-nowrap" title={t('columnHints.shelfNumber')}>{t('shelfNumber')}</th>
                {hasCover && <th className="px-3 py-2 w-14"><span className="sr-only">{t('cover')}</span></th>}
                <th className="px-3 py-2 font-medium" title={t('columnHints.bookTitle')}>{t('bookTitle')}</th>
                <th className="px-3 py-2 font-medium text-right whitespace-nowrap" title={t('columnHints.pages')}>{t('pages')}</th>
                <th className="px-3 py-2 font-medium whitespace-nowrap" title={t(onStatus && login && !readOnly ? 'columnHints.statusEdit' : 'columnHints.status')}>{t('status')}</th>
                <th className="px-3 py-2 font-medium whitespace-nowrap" title={t('columnHints.statusChanged')}>{t('statusChanged')}</th>
                <th className="px-3 py-2 font-medium whitespace-nowrap" title={t('columnHints.lastCommit')} data-testid="file-books-last-commit-head">{t('lastCommit')}</th>
                {assignment && <th className="px-3 py-2 font-medium whitespace-nowrap" title={t('columnHints.assignee')} data-testid="file-books-assignee-head">{t('assignee')}</th>}
                {creditStatus && <th className="px-3 py-2 font-medium whitespace-nowrap" title={t('columnHints.credit', { status: statusLabel(creditStatus.id) })} data-testid="file-books-credit-head">{statusLabel(creditStatus.id)}</th>}
              </tr>
            </thead>
            <tbody ref={tbodyRef}>
              {visible.map((r) => (
                <tr key={r.name} data-commit-path={r.commitPath} className="border-t border-[var(--ds-border)] hover:bg-[var(--ds-surface)]">
                  {canSelect && (
                    <td className="px-3 py-2">
                      <input
                        type="checkbox"
                        aria-label={t('selectBook', { name: r.name })}
                        checked={selected.has(r.name)}
                        onChange={() => undefined}
                        onClick={(e) => tick(r.name, !selected.has(r.name), e.shiftKey)}
                        data-testid="file-books-select"
                      />
                    </td>
                  )}
                  <td className="px-3 py-2 font-mono whitespace-nowrap">
                    {r.nameOpens === 'editor' ? (
                      <Link href={r.editorHref} className="text-[var(--ds-primary)] hover:underline" data-testid="file-books-name">
                        {r.name}
                      </Link>
                    ) : (
                      <Link href={r.openHref} className="text-[var(--ds-primary)] hover:underline" title={t('openCanvasList')} data-testid="file-books-open">
                        {r.name}
                      </Link>
                    )}
                    {r.resume && (
                      <Link
                        href={r.resume.href}
                        className="block mt-0.5 text-xs text-[var(--ds-primary)] hover:underline font-sans"
                        title={t('continueFromTitle', { page: r.resume.page, date: new Date(r.resume.at).toLocaleDateString() })}
                        data-testid="book-continue"
                      >
                        {t('continueFrom', { page: r.resume.page })}
                      </Link>
                    )}
                  </td>
                  {hasCover && <td className="px-3 py-1" data-testid="file-books-cover">{r.cover}</td>}
                  <td className="px-3 py-2 min-w-40">
                    {r.title}
                    {r.subtitle && <span className="block text-xs text-[var(--ds-fg-muted)]">{r.subtitle}</span>}
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums whitespace-nowrap">
                    {r.pages > 0 ? r.pages : <span className="text-xs text-[var(--ds-fg-muted)]">{t('noTextYet')}</span>}
                    {r.nameOpens === 'editor' ? (
                      <Link href={r.openHref} className="block mt-0.5 text-[11px] text-[var(--ds-primary)] hover:underline" title={t('openCanvasList')} data-testid="file-books-open">
                        {t('openCanvasListShort')}
                      </Link>
                    ) : (
                      <Link href={r.editorHref} className="block mt-0.5 text-[11px] text-[var(--ds-primary)] hover:underline" data-testid="file-books-editor">
                        {t('openEditorShort')}
                      </Link>
                    )}
                  </td>
                  <td className="px-3 py-2" data-testid="file-books-status">
                    <div className="inline-flex flex-col items-center">
                    {(() => {
                      const v = r.status
                      if (!v) return <span className="text-[11px] text-[var(--ds-fg-muted)]">{t('progressLoading')}</span>
                      if (v.kind === 'one') {
                        return onStatus && login && !readOnly ? (
                          <StatusPicker name={r.name} status={v.status ?? null} statuses={statuses} onPick={(next) => pickStatus(r.name, next)} />
                        ) : (
                          <StatusBadge status={v.status ?? null} stage={statusStageOf(statuses, v.status)} middleRank={middleRankOf(statuses, v.status)} label={statusLabel(v.status)} />
                        )
                      }
                      // The canvases differ: a small bar and the counts per status.
                      const values = [...Object.entries(v.counts).flatMap(([id, n]) => Array<string | null>(n).fill(id)), ...Array<string | null>(v.unset).fill(null)]
                      const progress = countProgress(values, statuses)
                      return (
                        <div className="flex flex-col gap-1 min-w-36" title={text.breakdown(progress)}>
                          <ProgressBar progress={progress} statuses={statuses} compact />
                          <span className="text-[11px] text-[var(--ds-fg-muted)] whitespace-nowrap" data-testid="file-books-status-counts">
                            {text.breakdown(progress)}
                          </span>
                        </div>
                      )
                    })()}
                    {onHistory && r.statusAt && (
                      <div className="mt-0.5 leading-4">
                        <StatusHistoryButton load={() => onHistory(r.name)} statuses={statuses} align="left" asLink />
                      </div>
                    )}
                    </div>
                  </td>
                  <td className="px-3 py-2 max-w-48">
                    {r.statusAt ? <StatusChangeLabel by={r.statusBy} at={r.statusAt} stacked /> : <span className="text-[11px] text-[var(--ds-fg-muted)]">—</span>}
                  </td>
                  <td className="px-3 py-2 max-w-48" data-testid="file-books-last-commit">
                    <LastCommitCell state={r.commitPath ? commits[r.commitPath] : null} paused={commitsPaused} />
                  </td>
                  {assignment && (
                    <td className="px-3 py-2 whitespace-nowrap" data-testid="file-books-assignee">
                      {r.assignee.kind === 'one' ? (
                        r.assignee.name
                      ) : r.assignee.kind === 'several' ? (
                        <span title={r.assignee.names.join(', ')}>{t('assigneeSeveral')}</span>
                      ) : (
                        <span className="text-[11px] text-[var(--ds-fg-muted)]">—</span>
                      )}
                    </td>
                  )}
                  {creditStatus && (
                    <td className="px-3 py-2 max-w-48" data-testid="file-books-credit">
                      {r.stages?.[creditStatus.id] ? (
                        <StatusChangeLabel by={r.stages[creditStatus.id].by || undefined} at={r.stages[creditStatus.id].at} stacked />
                      ) : (
                        <span className="text-[11px] text-[var(--ds-fg-muted)]">—</span>
                      )}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </StickyHeadTable>
      )}
      {footer}
    </>
  )
}

/** The page counts of a genetic book's pages as a status view: one status when all are alike, else the counts. */
function geneticStatusView(pages: readonly PageSummary[], statuses: readonly WorkflowStatus[]): ReturnType<typeof bookStatusView> | null {
  if (pages.length === 0) return null
  const counts: Record<string, number> = {}
  let unset = 0
  for (const s of pages) {
    const st = summaryStatus(s, statuses)
    if (st) counts[st] = (counts[st] ?? 0) + 1
    else unset++
  }
  return bookStatusView({ statusCounts: counts, statusUnset: unset })
}

function GeneticBookList({
  owner,
  repo,
  branch,
  root,
  statuses,
  assignment = false,
}: {
  owner: string
  repo: string
  branch?: string
  root: string
  statuses: readonly WorkflowStatus[]
  assignment?: boolean
}) {
  const t = useTranslations('Books')
  const text = useProgressTexts(statuses)
  const tTrial = useTranslations('Trial')
  const readOnly = isReadOnly(useRepoAccess(owner, repo))
  const te = useTranslations('BookErrors')
  const [listing, setListing] = useState<BookListing | null>(null)
  const [summaries, setSummaries] = useState<Record<string, PageSummary>>({})
  const [summaryTotal, setSummaryTotal] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const [showForm, setShowForm] = useState(false)

  const load = useCallback(() => {
    let cancelled = false
    setError(null)
    setListing(null)
    setSummaries({})
    setSummaryTotal(0)
    listBooks(owner, repo, undefined, branch, root).then(
      async (l) => {
        if (cancelled) return
        setListing(l)
        // Prioritize each book's first page so covers appear right away, then load remaining pages for progress.
        const firstPaths: string[] = []
        const restPaths: string[] = []
        for (const b of l.books) {
          b.meta.pages.forEach((p, idx) => {
            const path = pagePath(b.name, p)
            if (idx === 0) firstPaths.push(path)
            else restPaths.push(path)
          })
        }
        const paths = [...firstPaths, ...restPaths].slice(0, MAX_LIST_SUMMARY_PAGES)
        setSummaryTotal(paths.length)
        await mapLimit(paths, 6, async (path) => {
          const s = await getPageSummary(owner, repo, path, undefined, branch).catch(() => ({}))
          if (!cancelled) setSummaries((prev) => ({ ...prev, [path]: s }))
        })
      },
      (e) => !cancelled && setError(errorText(e, te)),
    )
    return () => {
      cancelled = true
    }
  }, [owner, repo, branch, root, te])
  useEffect(load, [load])

  const repoProgress = useMemo(() => {
    if (!listing) return null
    const allPaths = listing.books.flatMap((b) => b.meta.pages.map((p) => pagePath(b.name, p)))
    if (allPaths.length === 0) return null
    const loaded = allPaths.filter((p) => summaries[p])
    if (loaded.length === 0) return null
    return { counts: countProgress(loaded.map((p) => summaryStatus(summaries[p], statuses)), statuses), loaded: loaded.length }
  }, [listing, summaries, statuses])

  const locale = useLocale()
  // Where this browser stopped in each book (lib/bookmarks.ts); nothing is read from GitHub for it.
  const bookmarks = useMemo(() => readBookmarks(), [])

  const rows = useMemo<BookRowModel[]>(() => {
    if (!listing) return []
    return listing.books.map((b) => {
      const loadedPages = b.meta.pages.map((p) => summaries[pagePath(b.name, p)]).filter((s): s is PageSummary => Boolean(s))
      const lastChange = latestStatusChange(loadedPages.map((s) => (s.statusChange ? { by: s.statusChange.by ?? s.statusChange.who, at: s.statusChange.when } : null)))
      // One name when every page has the same assignee, else "several"; only once all pages were read.
      const allRead = b.meta.pages.length > 0 && loadedPages.length === b.meta.pages.length
      const agg = assignment && allRead ? aggregateAssignee(loadedPages.map((s) => s.assignee)) : ({ kind: 'none' } as AssigneeAggregate)
      const assignee: BookRowModel['assignee'] =
        agg.kind === 'one'
          ? { kind: 'one', name: agg.name }
          : agg.kind === 'several'
            ? { kind: 'several', names: [...new Set(loadedPages.map((s) => s.assignee).filter((a): a is string => !!a))].sort((x, y) => x.localeCompare(y)) }
            : { kind: 'none' }
      const bm = bookmarks[geneticBookmarkKey(owner, repo, branch, b.name)]
      const bmIndex = bm ? geneticBookmarkIndex(bm, b.meta.pages) : null
      const firstPath = b.meta.pages[0] ? pagePath(b.name, b.meta.pages[0]) : undefined
      return {
        name: b.name,
        title: b.meta.title,
        subtitle: [b.meta.holder, b.meta.shelfmark].filter(Boolean).join(' · ') || undefined,
        pages: b.meta.pages.length,
        status: geneticStatusView(loadedPages, statuses),
        statusAt: lastChange?.at,
        statusBy: lastChange?.by,
        assignee,
        openHref: booksHref(owner, repo, b.name, branch),
        commitPath: b.name,
        editorHref: firstPath ? editorHref(owner, repo, pagePath(b.name, b.meta.pages[bmIndex !== null && bmIndex >= 1 ? bmIndex : 0]), branch) : booksHref(owner, repo, b.name, branch),
        resume:
          bm && bmIndex !== null && bmIndex >= 1
            ? { href: editorHref(owner, repo, pagePath(b.name, b.meta.pages[bmIndex]), branch), page: bmIndex + 1, at: bm.at }
            : undefined,
        cover: b.meta.pages[0] ? (
          <PageThumbnail owner={owner} repo={repo} branch={branch} book={b.name} graphic={firstPath ? summaries[firstPath]?.graphic : undefined} alt="" className="w-10 h-14" px={120} />
        ) : undefined,
      }
    })
  }, [listing, summaries, statuses, assignment, bookmarks, owner, repo, branch])

  const paths = (name: string) => (listing?.books.find((b) => b.name === name)?.meta.pages ?? []).map((p) => pagePath(name, p))
  // One row per page already read (no extra requests), in the order of the list.
  const downloadPagesCsv = (names: string[]) => {
    if (!listing) return
    const rowsCsv: GeneticPageRow[] = []
    for (const n of names) {
      for (const path of paths(n)) {
        const s = summaries[path]
        if (!s) continue
        rowsCsv.push({ book: n, path, status: summaryStatus(s, statuses), by: s.statusChange?.by ?? s.statusChange?.who, at: s.statusChange?.when, assignee: s.assignee })
      }
    }
    downloadCsv(
      geneticPagesCsv(rowsCsv, { statusLabel: text.labels.plain, editorUrl: (path) => absoluteEditorUrl(locale, owner, repo, path, branch), assignment }),
      csvFileName(repo, new Date()),
    )
  }
  // Assign every page of the selected books in ONE commit.
  const assign = async (names: string[], assignee: Assignee | null, login: string) => {
    const all = names.flatMap(paths)
    const written = await geneticAdapter({ owner, repo, branch }).assign(all, assignee, { login, branch })
    const doneNames = names.filter((n) => paths(n).some((p) => written[p]))
    const who = assignee?.login ?? assignee?.name
    // Show it at once: the committed files differ only in their assignment line.
    setSummaries((prev) => {
      const next = { ...prev }
      for (const p of all) {
        if (!written[p]) continue
        const { assignee: _old, ...rest } = next[p] ?? {}
        void _old
        next[p] = { ...rest, ...(who ? { assignee: who } : {}) }
      }
      return next
    })
    return doneNames
  }

  const csvCapped = listing !== null && listing.books.reduce((n, b) => n + b.meta.pages.length, 0) > MAX_LIST_SUMMARY_PAGES
  const empty = listing !== null && listing.books.length === 0 && listing.broken.length === 0
  const addButton = (
    <button
      type="button"
      className={`${buttonClass} inline-flex items-center gap-1.5`}
      disabled={readOnly}
      title={readOnly ? tTrial('saveDisabled') : undefined}
      onClick={() => setShowForm(true)}
    >
      <Plus aria-hidden className="w-4 h-4" />
      {t('addBook')}
    </button>
  )

  return (
    <>
      <Breadcrumbs owner={owner} repo={repo} branch={branch} />
      <div>
        <h1 className="text-2xl font-semibold">{t('books')}</h1>
        <p className="text-sm text-[var(--ds-fg-muted)]">{t('booksIntro')}</p>
      </div>
      {showForm && listing && (
        <AddBookForm
          owner={owner}
          repo={repo}
          branch={branch}
          root={root}
          taken={new Set([...listing.books, ...listing.broken].map((b) => b.name.slice(b.name.lastIndexOf('/') + 1)))}
          onCancel={() => setShowForm(false)}
        />
      )}
      {error && <ErrorBox message={error} onRetry={load} />}
      {!listing && !error && <p className="text-sm text-[var(--ds-fg-muted)]">{t('loading')}</p>}
      {empty && !showForm && (
        <EmptyState
          icon={<Library aria-hidden className="w-7 h-7" />}
          title={t('noBooksTitle')}
          body={t('noBooks')}
          steps={[t('step1'), t('step2'), t('step3')]}
          action={addButton}
        />
      )}
      {listing && !empty && (
        <BookListView
          owner={owner}
          repo={repo}
          branch={branch}
          statuses={statuses}
          assignment={assignment}
          rows={rows}
          showCredit={false}
          overview={
            summaryTotal > 0 ? (
              <div data-testid="books-progress" className="flex flex-col gap-2">
                {repoProgress ? (
                  <>
                    <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 text-sm">
                      <span className="font-medium">{text.pages(repoProgress.counts)}</span>
                      <span className="text-xs text-[var(--ds-fg-muted)]">
                        {text.breakdown(repoProgress.counts)}
                        {repoProgress.loaded < summaryTotal ? ` · ${t('progressLoading')}` : ''}
                      </span>
                    </div>
                    <ProgressBar progress={repoProgress.counts} statuses={statuses} />
                  </>
                ) : (
                  <span className="text-xs text-[var(--ds-fg-muted)]">{t('progressLoading')}</span>
                )}
              </div>
            ) : undefined
          }
          onAssign={assign}
          onCsv={downloadPagesCsv}
          csvDisabled={summaryTotal === 0 || Object.keys(summaries).length < summaryTotal}
          csvTitle={csvCapped ? t('downloadCsvCapped', { count: MAX_LIST_SUMMARY_PAGES }) : undefined}
          actions={!showForm ? addButton : undefined}
          footer={
            listing.broken.length > 0 ? (
              <ul className="flex flex-col gap-2">
                {listing.broken.map((b) => (
                  <li key={b.name} className="p-3 rounded-lg border border-red-300 bg-red-50 text-sm text-red-800 dark:bg-red-950 dark:text-red-200 break-words">
                    <span className="font-medium">{b.name}</span>
                    <span className="block text-xs mt-1">{b.error}</span>
                  </li>
                ))}
              </ul>
            ) : undefined
          }
        />
      )}
    </>
  )
}

/** Books of an OCR repository where one TEI file is one book, read from the index. */
function FileBookList({
  owner,
  repo,
  branch,
  config,
  statuses,
  assignment = false,
}: {
  owner: string
  repo: string
  branch?: string
  config: Extract<BooksConfig, { layout: 'file-per-book' }>
  statuses: readonly WorkflowStatus[]
  assignment?: boolean
}) {
  const t = useTranslations('Books')
  const locale = useLocale()
  const text = useProgressTexts(statuses)
  const te = useTranslations('BookErrors')
  const [index, setIndex] = useState<BooksIndex | null | undefined>(undefined)
  // The error itself, translated when shown, so loading does not depend on the translator.
  const [error, setError] = useState<unknown>(null)
  const creditStatus = statuses.find((s) => s.credit)
  // Where this browser stopped in each book (lib/bookmarks.ts); nothing is read from GitHub for it.
  const bookmarks = useMemo(() => readBookmarks(), [])

  const load = useCallback(() => {
    let cancelled = false
    setError(null)
    setIndex(undefined)
    readBooksIndex(owner, repo, config.index, undefined, branch).then(
      (i) => !cancelled && setIndex(i),
      (e) => !cancelled && setError(e ?? new Error('Unknown error')),
    )
    return () => {
      cancelled = true
    }
  }, [owner, repo, branch, config.index])
  useEffect(load, [load])

  const entries = useMemo(() => (index ? Object.entries(index.books).sort(([a], [b]) => compareBookNames(a, b)) : []), [index])
  const rows = useMemo<BookRowModel[]>(
    () =>
      entries.map(([name, e]) => {
        const bm = bookmarks[bookmarkKey({ owner, repo, branch, path: e.file })]
        return {
          name,
          title: e.title,
          pages: e.pages,
          status: bookStatusView(e),
          statusAt: e.statusAt,
          statusBy: e.statusBy,
          assignee: bookAssigneeView(e),
          openHref: canvasListHref(owner, repo, e.file, branch),
          commitPath: e.file,
          editorHref: editorHref(owner, repo, e.file, branch),
          nameOpens: 'editor',
          resume:
            bm && bm.page >= 2 && !(e.pages > 0 && bm.page > e.pages)
              ? { href: `${editorHref(owner, repo, e.file, branch)}&page=${bm.page}`, page: bm.page, at: bm.at }
              : undefined,
          stages: e.stages,
        }
      }),
    [entries, bookmarks, owner, repo, branch],
  )

  // The rows as on screen: filtered and sorted. Only the index is read, so no request is made.
  const downloadBooksCsv = (names: string[]) => {
    const byName = new Map(entries)
    downloadCsv(
      ocrBooksCsv(names.flatMap((n) => (byName.has(n) ? [[n, byName.get(n)!] as [string, BooksIndexEntry]] : [])), {
        statusLabel: text.labels.plain,
        editorUrl: (file) => absoluteEditorUrl(locale, owner, repo, file, branch),
        unsetLabel: t('statusUnset'),
        creditStatus: creditStatus?.id,
        assignment,
      }),
      csvFileName(repo, new Date()),
    )
  }
  const downloadBooks = async (names: string[], onProgress: (done: number, total: number) => void) => {
    if (!index) return
    const { readBooksForDownload } = await import('@/lib/books-download')
    const { blob, fileName } = await readBooksForDownload(owner, repo, config.dir, names.map((n) => index.books[n].file), { branch, onProgress })
    downloadBlob(blob, fileName)
  }
  // Assign whole books in ONE commit (every changed book file and the index).
  const assign = async (names: string[], assignee: Assignee | null, login: string) => {
    if (!index) return []
    const paths = names.map((n) => index.books[n].file)
    const written = await ocrAdapter({ owner, repo, branch, dir: config.dir, index: config.index }).assign(paths, assignee, { login, branch })
    const done = names.filter((n) => written[index.books[n].file])
    // Show it at once: the committed entries differ only in `assignee` and `updated`.
    setIndex((prev) => {
      if (!prev) return prev
      const books = { ...prev.books }
      for (const n of done) {
        // The whole book was assigned: every canvas now has this assignee, so no "several".
        const { assignee: _old, assignees: _several, ...rest } = books[n]
        void _old
        void _several
        const who = assignee?.login ?? assignee?.name
        books[n] = { ...rest, ...(who ? { assignee: who } : {}) }
      }
      return { ...prev, books }
    })
    return done
  }
  // Every canvas of the book now has this status, so no counts.
  const withStatus = (prev: BooksIndex, name: string, status: string | null, change: StatusChange | null, login: string): BooksIndexEntry => {
    const { status: _old, statusCounts: _counts, statusUnset: _unset, ...rest } = prev.books[name]
    void _old
    void _counts
    void _unset
    const by = change?.by ?? login
    return {
      ...rest,
      ...(status ? { status } : {}),
      ...(change ? { statusBy: by, statusAt: change.when } : {}),
      ...(change && status ? { stages: { ...rest.stages, [status]: { by, at: change.when } } } : {}),
    }
  }
  const statusAt = { dir: config.dir, index: config.index, branch }
  // The status of a whole book, committed at once like the one in the editor.
  const changeStatus = async (name: string, status: string | null, login: string) => {
    if (!index) return
    const change = await setFileBookStatus(owner, repo, index.books[name].file, status, { ...statusAt, login })
    setIndex((prev) => prev && { ...prev, books: { ...prev.books, [name]: withStatus(prev, name, status, change, login) } })
  }
  // Of several, in ONE commit.
  const changeStatuses = async (names: string[], status: string | null, login: string) => {
    if (!index) return { changed: 0, mixed: 0 }
    const { changes, mixed } = await setFileBookStatuses(owner, repo, names.map((n) => index.books[n].file), status, { ...statusAt, login })
    const done = names.filter((n) => changes[index.books[n].file])
    setIndex((prev) => {
      if (!prev) return prev
      const books = { ...prev.books }
      for (const n of done) books[n] = withStatus(prev, n, status, changes[prev.books[n].file], login)
      return { ...prev, books }
    })
    return { changed: done.length, mixed: mixed.length }
  }
  const readHistory = async (name: string) => {
    const xml = base64ToUtf8(await readFileBase64(owner, repo, index!.books[name].file, branch))
    return readStatusChanges(new DOMParser().parseFromString(xml, 'application/xml').getElementsByTagNameNS('http://www.tei-c.org/ns/1.0', 'revisionDesc')[0])
  }

  return (
    <>
      <Breadcrumbs owner={owner} repo={repo} branch={branch} />
      <div>
        <h1 className="text-2xl font-semibold">{t('books')}</h1>
        <p className="text-sm text-[var(--ds-fg-muted)]">{t('fileBooksIntro')}</p>
      </div>
      {error !== null && <ErrorBox message={errorText(error, te)} onRetry={load} />}
      {index === undefined && error === null && <p className="text-sm text-[var(--ds-fg-muted)]">{t('loading')}</p>}
      {index === null && (
        <EmptyState
          icon={<Library aria-hidden className="w-7 h-7" />}
          title={t('noIndexTitle')}
          body={t('noIndex', { index: config.index, dir: config.dir || '/' })}
        />
      )}
      {index && (
        <BookListView
          owner={owner}
          repo={repo}
          branch={branch}
          statuses={statuses}
          assignment={assignment}
          rows={rows}
          showCredit
          onAssign={assign}
          onCsv={downloadBooksCsv}
          onDownload={downloadBooks}
          onStatus={changeStatus}
          onStatuses={changeStatuses}
          onHistory={readHistory}
        />
      )}
    </>
  )
}

// ----------------------------------------------- canvas list of one OCR book (one file per book)

const isAbsoluteUrl = (url: string) => /^[a-z][a-z0-9+.-]*:/i.test(url)

/** The canvases (surfaces) of one book file, with the status and assignee of each (docs/plans/workflow-status.md, Stage 5b). */
function FileCanvasList({
  owner,
  repo,
  branch,
  file,
  config,
  statuses,
  assignment = false,
}: {
  owner: string
  repo: string
  branch?: string
  file: string
  config: Extract<BooksConfig, { layout: 'file-per-book' }>
  statuses: readonly WorkflowStatus[]
  assignment?: boolean
}) {
  const t = useTranslations('Books')
  const te = useTranslations('BookErrors')
  const locale = useLocale()
  const { data: session } = useSession()
  const login = session?.user?.login
  const readOnly = isReadOnly(useRepoAccess(owner, repo))
  const canWrite = !!login && !readOnly
  const labels = useStatusLabels(statuses)
  const [data, setData] = useState<BookCanvases | null | undefined>(undefined)
  const [error, setError] = useState<unknown>(null)
  const [note, setNote] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null)
  const [collaborators, setCollaborators] = useState<string[]>([])
  useEffect(() => {
    let cancelled = false
    if (canWrite && assignment) void listCollaborators(owner, repo).then((c) => !cancelled && setCollaborators(c))
    return () => {
      cancelled = true
    }
  }, [canWrite, assignment, owner, repo])

  const load = useCallback(() => {
    let cancelled = false
    setError(null)
    setData(undefined)
    readBookCanvases(owner, repo, file, undefined, branch).then(
      (d) => !cancelled && setData(d),
      (e) => !cancelled && setError(e ?? new Error('Unknown error')),
    )
    return () => {
      cancelled = true
    }
  }, [owner, repo, branch, file])
  useEffect(load, [load])

  const editorBase = editorHref(owner, repo, file, branch)
  const rows: CanvasListRow[] = useMemo(
    () =>
      (data?.rows ?? []).map((r: CanvasRow) => ({
        key: r.id ?? `#${r.index}`,
        index: r.index,
        label: t('canvasPageLabel', { n: r.n }),
        ...(r.id ? { sub: r.id } : {}),
        status: r.status ?? null,
        loaded: true,
        ...(r.assignee ? { assignee: r.assignee } : {}),
        ...(r.last ? { last: r.last } : {}),
        href: `${editorBase}&page=${r.index}`,
        ...(r.id ? {} : { disabledReason: t('canvasNoId') }),
        ...(r.graphic && isAbsoluteUrl(r.graphic) ? { graphic: r.graphic } : {}),
      })),
    [data, editorBase, t],
  )
  const bookmark = useMemo(() => readBookmark({ owner, repo, branch, path: file }), [owner, repo, branch, file])
  const fileName = file.slice(file.lastIndexOf('/') + 1).replace(/\.xml$/i, '')

  const apply = async (keys: string[], values: CanvasEditValues) => {
    if (!login) return []
    setNote(null)
    try {
      const changed = await ocrAdapter({ owner, repo, branch, dir: config.dir, index: config.index }).editCanvases(file, keys, values, { login, branch })
      const at = new Date().toISOString()
      // Show it at once: the written lines name exactly the canvases in `changed`.
      setData((prev) =>
        prev
          ? {
              ...prev,
              rows: prev.rows.map((r) => {
                if (!r.id || !changed.includes(r.id)) return r
                const next: CanvasRow = { ...r, last: { by: login, at } }
                if (values.status !== undefined) {
                  if (values.status) next.status = values.status
                  else delete next.status
                }
                if (values.assignee !== undefined) {
                  const a = assigneeText(values.assignee)
                  if (a) next.assignee = a
                  else delete next.assignee
                }
                return next
              }),
            }
          : prev,
      )
      setNote({ kind: 'ok', text: changed.length === 0 ? t('bulkUnchanged') : t('bulkSaved', { count: changed.length }) })
      return changed
    } catch (e) {
      setNote({ kind: 'error', text: t('bulkFailed', { detail: errorText(e, te) }) })
      throw e
    }
  }

  const downloadCanvasCsv = () => {
    const out: CanvasCsvRow[] = rows.map((r) => ({
      book: file,
      canvas: data?.rows[r.index - 1]?.id ?? '',
      n: r.index,
      status: r.status,
      assignee: r.assignee,
      by: r.last?.by,
      at: r.last?.at,
      editorUrl: `${window.location.origin}/${locale}${r.href}`,
    }))
    downloadCsv(canvasListCsv(out, { statusLabel: labels.plain, assignment }), `${repo}-${fileName}-canvases-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}.csv`)
  }

  return (
    <>
      <Breadcrumbs owner={owner} repo={repo} branch={branch} book={fileName} folder={dirOf(file)} />
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold">{data?.title || fileName}</h1>
          <p className="text-sm text-[var(--ds-fg-muted)]">{t('canvasListIntro')}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {bookmark && bookmark.page >= 2 && bookmark.page <= rows.length && (
            <Link href={`${editorBase}&page=${bookmark.page}`} className={`${buttonClass} inline-flex items-center`} data-testid="canvas-continue" title={t('continueFromTitle', { page: bookmark.page, date: new Date(bookmark.at).toLocaleDateString() })}>
              {t('continueFrom', { page: bookmark.page })}
            </Link>
          )}
          <Link href={editorBase} className={`${subtleButton} inline-flex items-center`}>
            {t('openEditorShort')}
          </Link>
        </div>
      </div>
      {error !== null && <ErrorBox message={errorText(error, te)} onRetry={load} />}
      {data === undefined && error === null && <p className="text-sm text-[var(--ds-fg-muted)]">{t('loading')}</p>}
      {data === null && <p className="text-sm text-[var(--ds-fg-muted)]">{t('canvasFileMissing', { path: file })}</p>}
      {data && data.rows.length === 0 && <p className="text-sm text-[var(--ds-fg-muted)]">{t('noCanvases')}</p>}
      {data && data.rows.length > 0 && (
        <CanvasTable
          rows={rows}
          statuses={statuses}
          assignment={assignment}
          canWrite={canWrite}
          collaborators={collaborators}
          note={note}
          onApply={apply}
          toolbar={<CsvButton onClick={downloadCanvasCsv} />}
          renderThumb={(r) =>
            r.graphic ? <PageThumbnail owner={owner} repo={repo} branch={branch} book={file} graphic={r.graphic} alt="" className="w-10 h-14 rounded" px={80} /> : <span className="w-10 h-14 shrink-0 rounded bg-[var(--ds-surface)]" aria-hidden />
          }
        />
      )}
    </>
  )
}

function AddBookForm({
  owner,
  repo,
  branch,
  root,
  taken,
  onCancel,
}: {
  owner: string
  repo: string
  branch?: string
  /** Folder the new book goes in ("" = repository root). */
  root: string
  /** Folder names already used under `root`. */
  taken: Set<string>
  onCancel: () => void
}) {
  const t = useTranslations('Books')
  const te = useTranslations('BookErrors')
  const router = useRouter()
  const [manifest, setManifest] = useState('')
  const [title, setTitle] = useState('')
  const [holder, setHolder] = useState('')
  const [shelfmark, setShelfmark] = useState('')
  const [name, setName] = useState('')
  const [nameEdited, setNameEdited] = useState(false)
  const [busy, setBusy] = useState(false)
  const [reading, setReading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const suggested = slugify(shelfmark || title)
  const folder = nameEdited ? name : suggested
  const nameProblem = !folder ? null : !isValidName(folder) ? t('nameInvalid') : taken.has(folder) ? t('nameTaken') : null

  // Reading the title is not saving: it has its own state, so the create button does not say "saving".
  const readManifest = async () => {
    setReading(true)
    setError(null)
    try {
      const m = await fetchManifest(manifest)
      if (!title && m.label) setTitle(m.label)
    } catch (e) {
      setError(errorText(e, te))
    } finally {
      setReading(false)
    }
  }

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!title.trim() || !folder || nameProblem) return
    setBusy(true)
    setError(null)
    try {
      const path = root ? `${root}/${folder}` : folder
      await createBook(owner, repo, path, {
        title: title.trim(),
        holder: holder.trim() || undefined,
        shelfmark: shelfmark.trim() || undefined,
        manifest: manifest.trim() || undefined,
      }, undefined, branch)
      router.push(booksHref(owner, repo, path, branch))
    } catch (err) {
      setError(errorText(err, te))
      setBusy(false)
    }
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-3 p-4 border border-[var(--ds-border)] rounded-xl bg-[var(--ds-surface)]">
      <h2 className="font-semibold">{t('newBook')}</h2>
      <label className="flex flex-col gap-1 text-sm">
        {t('manifestUrlOptional')}
        <div className="flex gap-2">
          <input className={inputClass} value={manifest} onChange={(e) => setManifest(e.target.value)} placeholder="https://…/manifest.json" />
          <button type="button" className={`${subtleButton} whitespace-nowrap`} disabled={!manifest || busy || reading} onClick={readManifest}>
            {reading ? t('readingTitle') : t('readTitle')}
          </button>
        </div>
        <span className="text-xs text-[var(--ds-fg-muted)]">{t('manifestHint')}</span>
      </label>
      <label className="flex flex-col gap-1 text-sm">
        {t('bookTitle')} *
        <input className={inputClass} value={title} onChange={(e) => setTitle(e.target.value)} required />
      </label>
      <div className="flex flex-col sm:flex-row gap-3">
        <label className="flex-1 flex flex-col gap-1 text-sm">
          {t('holder')}
          <input className={inputClass} value={holder} onChange={(e) => setHolder(e.target.value)} placeholder={t('holderPlaceholder')} />
        </label>
        <label className="flex-1 flex flex-col gap-1 text-sm">
          {t('shelfmark')}
          <input className={inputClass} value={shelfmark} onChange={(e) => setShelfmark(e.target.value)} placeholder={t('shelfmarkPlaceholder')} />
        </label>
      </div>
      <label className="flex flex-col gap-1 text-sm">
        {t('folderName')}
        <input
          className={inputClass}
          value={folder}
          onChange={(e) => {
            setName(e.target.value)
            setNameEdited(true)
          }}
        />
        <span className="text-xs text-[var(--ds-fg-muted)]">{t('folderHint')}</span>
        {nameProblem && <span className="text-xs text-red-600">{nameProblem}</span>}
      </label>
      {error && <ErrorBox message={error} />}
      <div className="flex items-center gap-2">
        <button type="submit" className={buttonClass} disabled={busy || reading || !title.trim() || !folder || Boolean(nameProblem)}>
          {busy ? t('saving') : t('createBook')}
        </button>
        <button type="button" className={subtleButton} disabled={busy} onClick={onCancel}>
          {t('cancel')}
        </button>
      </div>
    </form>
  )
}

// ------------------------------------------------------------------ one book

function BookPage({
  owner,
  repo,
  branch,
  name,
  folder,
  statuses,
  assignment = false,
}: {
  owner: string
  repo: string
  branch?: string
  name: string
  folder: string
  statuses: readonly WorkflowStatus[]
  /** `"assignment": true`: the assignee of each page, tick boxes and the bulk "Assign N selected" bar. */
  assignment?: boolean
}) {
  const t = useTranslations('Books')
  const te2 = useTranslations('BookErrors')
  const { data: session } = useSession()
  const login = session?.user?.login
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set())
  const [assigning, setAssigning] = useState(false)
  const [assignNote, setAssignNote] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null)
  const [collaborators, setCollaborators] = useState<string[]>([])
  const [offerClosed, setOfferClosed] = useState(false)
  const bookmark = useMemo(() => readBookmarks()[geneticBookmarkKey(owner, repo, branch, name)] ?? null, [owner, repo, branch, name])
  const text = useProgressTexts(statuses)
  const tTrial = useTranslations('Trial')
  const readOnly = isReadOnly(useRepoAccess(owner, repo))
  const canAssign = assignment && !!login && !readOnly
  useEffect(() => {
    let cancelled = false
    if (canAssign) void listCollaborators(owner, repo).then((c) => !cancelled && setCollaborators(c))
    return () => {
      cancelled = true
    }
  }, [canAssign, owner, repo])
  const te = useTranslations('BookErrors')
  const [book, setBook] = useState<BookDetail | null>(null)
  const [summaries, setSummaries] = useState<Record<string, PageSummary>>({})
  const [statusFilter, setStatusFilter] = useState<string>('all')
  const [error, setError] = useState<string | null>(null)
  const [adding, setAdding] = useState(false)
  // The canvas list (a table) is the first view of a book; the thumbnail grid stays as the other one (`view=thumbnails`).
  const searchParams = useSearchParams()
  const [view, setView] = useState<'table' | 'thumbnails'>(searchParams.get('view') === 'thumbnails' ? 'thumbnails' : 'table')
  const [tableNote, setTableNote] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null)
  const locale = useLocale()

  const statusLabel = text.labels.label

  const load = useCallback(() => {
    let cancelled = false
    setError(null)
    setBook(null)
    setSummaries({})
    getBook(owner, repo, name, undefined, branch).then(
      async (b) => {
        if (cancelled) return
        setBook(b)
        // Each page's image and canvas live in its TEI; read them a few at a time.
        const paths = [...b.pages.filter((p) => !p.missing), ...b.unlisted].map((p) => p.path)
        await mapLimit(paths, 6, async (path) => {
          const s = await getPageSummary(owner, repo, path, undefined, branch).catch(() => ({}))
          if (!cancelled) setSummaries((prev) => ({ ...prev, [path]: s }))
        })
      },
      (e) => !cancelled && setError(errorText(e, te)),
    )
    return () => {
      cancelled = true
    }
  }, [owner, repo, branch, name, te])
  useEffect(load, [load])

  const usedCanvases = useMemo(
    () => new Set(Object.values(summaries).flatMap((s) => (s.canvas ? [s.canvas] : []))),
    [summaries],
  )

  // Assign the ticked pages in ONE commit of their page files (lib/workflow/adapters.ts).
  const assignSelected = async (assignee: Assignee | null) => {
    if (!login || !book) return
    const paths = book.pages.filter((p) => !p.missing && selected.has(p.path)).map((p) => p.path)
    if (paths.length === 0) return
    setAssigning(true)
    setAssignNote(null)
    try {
      const written = await geneticAdapter({ owner, repo, branch }).assign(paths, assignee, { login, branch })
      const done = paths.filter((p) => written[p])
      const text = assignee?.login ?? assignee?.name
      // Show it at once: the committed files differ only in their assignment line.
      setSummaries((prev) => {
        const next = { ...prev }
        for (const p of done) {
          const { assignee: _old, ...rest } = next[p] ?? {}
          void _old
          next[p] = { ...rest, ...(text ? { assignee: text } : {}) }
        }
        return next
      })
      setSelected(new Set())
      setAssignNote({
        kind: 'ok',
        text: done.length === 0 ? t('assigneeUnchangedPages') : assignee ? t('assigneePagesSaved', { count: done.length, who: text ?? '' }) : t('assigneePagesClearedSaved', { count: done.length }),
      })
    } catch (error) {
      setAssignNote({ kind: 'error', text: t('assigneeFailed', { detail: errorText(error, te2) }) })
      throw error
    } finally {
      setAssigning(false)
    }
  }

  // Status and/or assignee of the ticked pages (canvas list): ONE commit of the page files.
  const applyToPages = async (paths: string[], values: CanvasEditValues) => {
    if (!login) return []
    setTableNote(null)
    try {
      const changed = await geneticAdapter({ owner, repo, branch }).editCanvases(name, paths, values, { login, branch })
      const when = new Date().toISOString()
      setSummaries((prev) => {
        const next = { ...prev }
        for (const p of changed) {
          const s: PageSummary = { ...(next[p] ?? {}) }
          if (values.status !== undefined) {
            if (values.status) s.status = values.status
            else delete s.status
            s.statusChange = { status: values.status ?? undefined, when, by: login }
          }
          if (values.assignee !== undefined) {
            const a = assigneeText(values.assignee)
            if (a) s.assignee = a
            else delete s.assignee
          }
          next[p] = s
        }
        return next
      })
      setTableNote({ kind: 'ok', text: changed.length === 0 ? t('bulkUnchanged') : t('bulkSaved', { count: changed.length }) })
      return changed
    } catch (e) {
      setTableNote({ kind: 'error', text: t('bulkFailed', { detail: errorText(e, te2) }) })
      throw e
    }
  }

  const crumbs = <Breadcrumbs owner={owner} repo={repo} branch={branch} book={book?.meta.title ?? name} folder={folder} />
  if (error) {
    return (
      <>
        {crumbs}
        <ErrorBox message={error} onRetry={load} />
      </>
    )
  }
  if (!book) {
    return (
      <>
        {crumbs}
        <p className="text-sm text-[var(--ds-fg-muted)]">{t('loading')}</p>
      </>
    )
  }
  const allSummarized = book.pages.every((p) => p.missing || summaries[p.path])
  const presentPages = book.pages.filter((p) => !p.missing)
  const loadedPresent = presentPages.filter((p) => summaries[p.path])
  const bookProgress = loadedPresent.length > 0 ? countProgress(loadedPresent.map((p) => summaryStatus(summaries[p.path], statuses)), statuses) : null
  const filteredPages = book.pages
    .map((p, i) => ({ page: p, index: i + 1 }))
    .filter(({ page }) => {
      if (statusFilter === 'all') return true
      if (page.missing) return false
      const s = summaries[page.path]
      if (!s) return false
      const effective = summaryStatus(s, statuses)
      return statusFilter === 'unset' ? effective === null : effective === statusFilter
    })

  const tableRows: CanvasListRow[] = book.pages.map((p, i) => {
    const s = summaries[p.path]
    const loaded = Boolean(s) && !p.missing
    const lastChange = s?.statusChange ? { by: s.statusChange.by ?? s.statusChange.who, at: s.statusChange.when } : undefined
    return {
      key: p.path,
      index: i + 1,
      label: pageDisplay(s?.title, book.meta.title, p.name).label,
      sub: p.missing ? t('pageFileMissing') : p.name,
      status: loaded ? summaryStatus(s, statuses) : null,
      loaded,
      ...(s?.assignee ? { assignee: s.assignee } : {}),
      ...(lastChange ? { last: lastChange } : {}),
      ...(s?.lastSave ? { saved: s.lastSave } : {}),
      ...(p.missing ? { disabledReason: t('pageFileMissing') } : { href: editorHref(owner, repo, p.path, branch) }),
      ...(s?.graphic ? { graphic: s.graphic } : {}),
    }
  })
  const downloadCanvasCsv = () => {
    const out: CanvasCsvRow[] = tableRows
      .filter((r) => r.loaded)
      .map((r) => ({
        book: name,
        canvas: pageNameOfPath(r.key),
        n: r.index,
        status: r.status,
        assignee: r.assignee,
        by: r.last?.by,
        at: r.last?.at,
        savedBy: r.saved?.by,
        savedAt: r.saved?.at,
        editorUrl: absoluteEditorUrl(locale, owner, repo, r.key, branch),
      }))
    downloadCsv(canvasListCsv(out, { statusLabel: text.labels.plain, assignment }), `${repo}-${name.slice(name.lastIndexOf('/') + 1)}-canvases-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}.csv`)
  }

  const card = (p: { name: string; path: string; missing?: boolean }, n?: number) => {
    const s = summaries[p.path]
    const loaded = Boolean(s) && !p.missing
    const st = loaded ? summaryStatus(s, statuses) : null
    const words = s?.wordCount ?? 0
    const lines = s?.lineCount ?? 0
    const { label, side } = pageDisplay(s?.title, book.meta.title, p.name)
    const picture = (
      <div className="relative">
        <PageThumbnail owner={owner} repo={repo} branch={branch} book={book.name} graphic={s?.graphic} alt="" className="w-full aspect-[3/4]" px={400} />
        {n !== undefined && (
          <span className="absolute top-2 left-2 min-w-6 h-6 px-1.5 rounded-full bg-black/60 text-white text-xs flex items-center justify-center">
            {n}
          </span>
        )}
        {side && (
          <span className="absolute top-2 right-2 h-6 px-2 rounded-full bg-[var(--ds-bg)]/90 text-xs flex items-center shadow-sm">
            {t(side === 'left' ? 'sideLeft' : 'sideRight')}
          </span>
        )}
      </div>
    )
    const caption = (
      <div className="p-2.5 flex flex-col gap-1 border-t border-[var(--ds-border)]">
        <div className="flex items-center justify-between gap-1.5 min-w-0">
          <span className={`text-sm font-medium truncate ${p.missing ? 'text-red-700 dark:text-red-400' : 'group-hover:text-[var(--ds-primary)]'}`} title={label}>
            {s || p.missing ? label : ' '}
          </span>
          {loaded && (
            <StatusBadge status={st} stage={statusStageOf(statuses, st)} middleRank={middleRankOf(statuses, st)} label={statusLabel(st)} />
          )}
        </div>
        <span className="flex items-center gap-1.5 text-[11px] text-[var(--ds-fg-muted)] min-w-0">
          <span className="truncate" title={p.name}>
            {p.missing ? t('pageFileMissing') : p.name}
          </span>
          {s?.canvas && <span className="shrink-0 px-1 rounded border border-[var(--ds-border)]">IIIF</span>}
        </span>
        {s && !p.missing && (words > 0 || lines > 0) && (
          <span className="text-[11px] text-[var(--ds-fg-muted)]">
            {lines > 0 ? t('pageCountsWithLines', { words, lines }) : t('pageCounts', { words })}
          </span>
        )}
        {s?.statusChange && !p.missing && (
          <StatusChangeLabel by={s.statusChange.by ?? s.statusChange.who} at={s.statusChange.when} />
        )}
        {s?.lastSave && !p.missing && (
          <span className="inline-flex items-center gap-1 min-w-0 text-[11px] text-[var(--ds-fg-muted)]" data-testid="book-page-last-save">
            <span className="shrink-0">{t('canvasLastSave')}</span>
            <StatusChangeLabel by={s.lastSave.by} at={s.lastSave.at} kind="save" />
          </span>
        )}
        {assignment && loaded && (
          <span className="text-[11px] text-[var(--ds-fg-muted)] truncate" data-testid="book-page-assignee">
            {t('assigneeShort', { name: s?.assignee ?? t('assigneeNone') })}
          </span>
        )}
      </div>
    )
    return (
      <li key={p.path} className="relative">
        {canAssign && !p.missing && (
          <input
            type="checkbox"
            className="absolute bottom-2.5 right-2.5 z-10"
            aria-label={t('selectPage', { name: p.name })}
            checked={selected.has(p.path)}
            onChange={(ev) => setSelected((prev) => { const next = new Set(prev); if (ev.target.checked) next.add(p.path); else next.delete(p.path); return next })}
            data-testid="book-page-select"
          />
        )}
        {p.missing ? (
          <div className="h-full rounded-lg border border-red-300 overflow-hidden">
            {picture}
            {caption}
          </div>
        ) : (
          <Link href={editorHref(owner, repo, p.path, branch)} className={cardClass} aria-label={`${n ?? ''} ${label}`.trim()}>
            {picture}
            {caption}
          </Link>
        )}
      </li>
    )
  }
  const grid = 'grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4'
  const addPagesButton = (
    // Wait for the page summaries so already-added canvases are marked.
    <button
      type="button"
      className={`${buttonClass} inline-flex items-center gap-1.5`}
      disabled={!allSummarized || readOnly}
      title={readOnly ? tTrial('saveDisabled') : undefined}
      onClick={() => setAdding(true)}
    >
      <Plus aria-hidden className="w-4 h-4" />
      {t('addPagesButton')}
    </button>
  )

  return (
    <>
      {crumbs}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold">{book.meta.title}</h1>
          <p className="text-sm text-[var(--ds-fg-muted)] flex flex-wrap items-center gap-x-2">
            {[
              [book.meta.holder, book.meta.shelfmark].filter(Boolean).join(' · ') || null,
              book.pages.length > 0 ? t('pageCount', { count: book.pages.length }) : null,
            ]
              .filter(Boolean)
              .map((x, i) => (
                <span key={i}>
                  {i > 0 && <span aria-hidden className="mr-2">·</span>}
                  {x}
                </span>
              ))}
            {book.meta.manifest && (
              <a href={book.meta.manifest} target="_blank" rel="noreferrer" className="inline-flex items-center gap-0.5 hover:underline">
                <span aria-hidden className="mr-1.5">·</span>
                IIIF manifest
                <ExternalLink aria-hidden className="w-3 h-3" />
              </a>
            )}
          </p>
        </div>
        {book.pages.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded border border-[var(--ds-border)] overflow-hidden text-sm" role="group" aria-label={t('viewLabel')}>
              {(['table', 'thumbnails'] as const).map((v) => (
                <button
                  key={v}
                  type="button"
                  aria-pressed={view === v}
                  onClick={() => setView(v)}
                  data-testid={`view-${v}`}
                  className={`px-3 py-1.5 cursor-pointer ${view === v ? 'bg-[var(--ds-primary)] text-white' : 'hover:bg-[var(--ds-surface)]'}`}
                >
                  {t(v === 'table' ? 'viewTable' : 'viewThumbnails')}
                </button>
              ))}
            </div>
            {addPagesButton}
          </div>
        )}
      </div>
      {book.pages.length === 0 ? (
        <EmptyState
          icon={<ImagePlus aria-hidden className="w-7 h-7" />}
          title={t('noPagesTitle')}
          body={t('noPages')}
          action={addPagesButton}
        />
      ) : (
        <>
          {bookProgress && (
            <section
              className="rounded-lg border border-[var(--ds-border)] bg-[var(--ds-bg)] px-4 py-3 flex flex-col gap-2.5"
              data-testid="book-progress"
            >
              <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 text-sm">
                <span className="font-medium">
                  {text.pages(
                    { ...bookProgress, percent: presentPages.length > 0 ? Math.round((bookProgress.finished / presentPages.length) * 100) : 0 },
                    presentPages.length,
                  )}
                </span>
                <span className="text-xs text-[var(--ds-fg-muted)]">
                  {text.breakdown(bookProgress)}
                  {!allSummarized ? ` · ${t('progressLoading')}` : ''}
                </span>
              </div>
              <ProgressBar progress={bookProgress} statuses={statuses} total={presentPages.length} />
              {view === 'thumbnails' && <div className="flex flex-wrap items-center gap-1.5 text-xs" role="group" aria-label={t('filterAll')}>
                {['all', ...(bookProgress.unset > 0 ? ['unset'] : []), ...statuses.map((s) => s.id)].map((f) => {
                  const count = f === 'all' ? book.pages.length : f === 'unset' ? bookProgress.unset : bookProgress.byId[f]
                  const active = statusFilter === f
                  const label = f === 'all' ? t('filterAll') : statusLabel(f === 'unset' ? null : f)
                  return (
                    <button
                      key={f}
                      type="button"
                      onClick={() => setStatusFilter(f)}
                      aria-pressed={active}
                      className={`px-2.5 py-1 rounded-full border cursor-pointer transition ${
                        active
                          ? 'bg-[var(--ds-primary)] text-white border-[var(--ds-primary)]'
                          : 'border-[var(--ds-border)] text-[var(--ds-fg-muted)] hover:bg-[var(--ds-surface)]'
                      }`}
                    >
                      {label} ({count})
                    </button>
                  )
                })}
              </div>}
            </section>
          )}
          {bookmark && !offerClosed && (() => {
            const i = geneticBookmarkIndex(bookmark, book.pages.map((p) => p.name))
            const target = i !== null && i >= 1 && !book.pages[i].missing ? book.pages[i] : null
            return target ? (
              <div className="flex flex-wrap items-center gap-3 px-3 py-2 text-sm rounded border border-[var(--ds-border)] bg-[var(--ds-surface)]" data-testid="bookmark-offer">
                <Link
                  href={editorHref(owner, repo, target.path, branch)}
                  className="px-2.5 py-1 rounded bg-[var(--ds-primary)] text-white hover:bg-[var(--ds-primary-hover)]"
                  data-testid="bookmark-continue"
                >
                  {t('continueFromDate', { page: (i ?? 0) + 1, date: new Date(bookmark.at).toLocaleDateString() })}
                </Link>
                <button type="button" className="text-xs underline cursor-pointer" onClick={() => setOfferClosed(true)}>
                  {t('continueNotNow')}
                </button>
                <span className="text-xs text-[var(--ds-fg-muted)]">{t('continueFromTitleShort')}</span>
              </div>
            ) : null
          })()}
          {view === 'table' && (
            <CanvasTable
              rows={tableRows}
              statuses={statuses}
              assignment={assignment}
              lastSave
              canWrite={!!login && !readOnly}
              collaborators={collaborators}
              note={tableNote}
              onApply={applyToPages}
              toolbar={<CsvButton onClick={downloadCanvasCsv} />}
              renderThumb={(r) => (
                <PageThumbnail owner={owner} repo={repo} branch={branch} book={book.name} graphic={r.graphic} alt="" className="w-10 h-14 rounded" px={80} />
              )}
            />
          )}
          {view === 'thumbnails' && canAssign && (
            <div className="flex flex-wrap items-center gap-3 rounded border border-[var(--ds-border)] bg-[var(--ds-surface)] px-3 py-2" data-testid="book-assign-bar">
              <span className="text-sm" data-testid="book-selected-count">{t('selectedCountPages', { count: selected.size })}</span>
              <AssigneeChooser
                collaborators={collaborators}
                busy={assigning}
                applyLabel={t('assignSelectedPages', { count: selected.size })}
                onApply={assignSelected}
              />
              {selected.size === 0 && <span className="text-xs text-[var(--ds-fg-muted)]">{t('selectPagesFirst')}</span>}
              <button
                type="button"
                className="text-xs underline cursor-pointer"
                onClick={() => setSelected(new Set(filteredPages.filter(({ page }) => !page.missing).map(({ page }) => page.path)))}
              >
                {t('selectAllShownPages')}
              </button>
            </div>
          )}
          {view === 'thumbnails' && assignNote && (
            <p className={`text-sm ${assignNote.kind === 'error' ? 'text-red-600' : 'text-[var(--ds-fg-muted)]'}`} role="status" data-testid="book-assign-note">
              {assignNote.text}
            </p>
          )}
          {view === 'thumbnails' && (
            <>
              <p className="text-xs text-[var(--ds-fg-muted)] -mt-2">{t('openPageHint')}</p>
              {filteredPages.length === 0 ? (
                <p className="text-sm text-[var(--ds-fg-muted)] py-6 text-center">{t('noMatchingPages')}</p>
              ) : (
                <ol className={grid}>{filteredPages.map(({ page, index }) => card(page, index))}</ol>
              )}
            </>
          )}
        </>
      )}
      {book.unlisted.length > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className="font-semibold text-sm">{t('unlistedTitle')}</h2>
          <p className="text-xs text-[var(--ds-fg-muted)]">{t('unlistedHint')}</p>
          <ul className={grid}>{book.unlisted.map((p) => card(p))}</ul>
        </section>
      )}
      {adding && (
        <AddPagesDialog
          owner={owner}
          repo={repo}
          branch={branch}
          book={book}
          usedCanvases={usedCanvases}
          open={adding}
          onClose={() => setAdding(false)}
          onAdded={() => {
            setAdding(false)
            load()
          }}
        />
      )}
    </>
  )
}
