// Book view for book-based modes (docs/plans/editor-modes.md, Stage 2).
//   /books?owner=&repo=          books in the repository, "add book"
//   /books?owner=&repo=&book=    pages of one book, "add pages"
// Only repositories whose .tei-editor.json says "genetic" are shown here with
// those write actions. An OCR repository with "books": {"layout": "file-per-book"}
// gets a read-only list from its index file instead (docs/plans/ocr-books.md), so
// nothing is ever written into an OCR (Toyo Bunko) repository from this page.

import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import { useLocale, useTranslations } from 'use-intl'
import { errorText } from '@/lib/error-text'
import { BookOpen, ChevronRight, Download, ExternalLink, FileText, ImagePlus, Library, Plus, Search } from 'lucide-react'
import { useSession } from '@/lib/session'
import { useSearchParams } from '@/src/navigation'
import { Link, useRouter } from '@/src/i18n/navigation'
import { SimpleHeader } from '@/components/layout/SimpleHeader'
import { booksConfigOf, resolveEditorMode, workflowStatusesOf, type BooksConfig, type EditorModeConfig } from '@/lib/editor-mode'
import { AssigneeChooser } from '@/components/books/AssigneeChooser'
import { type Assignee } from '@/lib/assignment-change'
import { listCollaborators } from '@/lib/collaborators'
import { bookmarkKey, readBookmarks } from '@/lib/bookmarks'
import { compareBookNames, countBookStatuses, type BooksIndex } from '@/lib/ocr-books'
import { downloadCsv, csvFileName, geneticPagesCsv, ocrBooksCsv, type GeneticPageRow } from '@/lib/books-csv'
import { useStatusLabels } from '@/lib/use-status-labels'
import {
  finishedCount,
  finishedId,
  finishedPercent,
  isDefaultStatuses,
  statusIndexOf,
  statusStageOf,
  middleRankOf,
  type StatusStage,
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
  readBooksIndex,
  setFileBookAssignments,
  type BookDetail,
  type BookEntry,
  type BookListing,
} from '@/lib/book-store'
import { fetchManifest } from '@/lib/page-image'
import { PageThumbnail } from '@/components/books/PageThumbnail'
import { AddPagesDialog } from '@/components/books/AddPagesDialog'
import { isReadOnly, useRepoAccess } from '@/lib/repo-access'
import { TrialBanner } from '@/components/TrialBanner'
import { latestStatusChange, StatusChangeLabel } from '@/components/books/StatusChangeLabel'
import { middleTone } from '@/components/books/status-tones'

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
  const branch = (searchParams.get('branch') || searchParams.get('gh_branch') || '').trim() || undefined
  // Where to look for `.tei-editor.json`: a book's own folder (a book name is its folder's path), else `folder`.
  const folder = book || (searchParams.get('folder') ?? '').replace(/^\/+|\/+$/g, '')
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
        <FileBookList owner={owner} repo={repo} branch={branch} config={booksConfig} statuses={statuses} assignment={mode.config?.assignment === true} />
      </Shell>
    )
  }
  return (
    <Shell>
      {trialBanner}
      {book ? (
        <BookPage owner={owner} repo={repo} branch={branch} name={book} folder={booksConfig.root} statuses={statuses} />
      ) : (
        <BookList owner={owner} repo={repo} branch={branch} root={booksConfig.root} statuses={statuses} />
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

/** Colours follow the position in the status list: the last is green, those between are `middleTone`, the first is grey. */
function statusBadgeStyle(stage: StatusStage, middleRank = 0): { pill: string; dot: string } {
  if (stage === 'last') {
    return {
      pill: 'bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800',
      dot: 'bg-emerald-500',
    }
  }
  if (stage === 'middle') {
    const { pill, dot } = middleTone(middleRank)
    return { pill, dot }
  }
  if (stage === 'unset') {
    return {
      pill: 'bg-transparent text-[var(--ds-fg-muted)] border-dashed border-[var(--ds-border)]',
      dot: 'border border-neutral-400',
    }
  }
  if (stage === 'unknown') {
    return {
      pill: 'bg-transparent text-red-800 border-dashed border-red-300 dark:text-red-300 dark:border-red-800',
      dot: 'bg-red-400',
    }
  }
  return {
    pill: 'bg-[var(--ds-surface)] text-[var(--ds-fg-muted)] border-[var(--ds-border)]',
    dot: 'bg-neutral-400',
  }
}

function StatusBadge({
  status,
  stage,
  label,
  middleRank = 0,
}: {
  status: string | null
  stage: StatusStage
  label: string
  middleRank?: number
}) {
  const { pill, dot } = statusBadgeStyle(stage, middleRank)
  return (
    <span
      className={`inline-flex items-center gap-1 px-1.5 py-0.5 text-[10px] font-medium rounded-full border shrink-0 whitespace-nowrap ${pill}`}
      data-page-status={status ?? 'unset'}
    >
      <span className={`w-1.5 h-1.5 rounded-full ${dot}`} aria-hidden />
      {label}
    </span>
  )
}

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

// ------------------------------------------------------------------ book list

/** The first page's image stands in for a cover. */
function BookCover({ owner, repo, branch, book, graphic }: { owner: string; repo: string; branch?: string; book: BookEntry; graphic?: string }) {
  if (!book.meta.pages[0]) {
    return (
      <div className="w-full aspect-[3/4] flex items-center justify-center bg-[var(--ds-surface)] text-[var(--ds-fg-muted)]">
        <BookOpen aria-hidden className="w-10 h-10 opacity-50" />
      </div>
    )
  }
  return <PageThumbnail owner={owner} repo={repo} branch={branch} book={book.name} graphic={graphic} alt="" className="w-full aspect-[3/4]" px={400} />
}

function BookList({ owner, repo, branch, root, statuses }: { owner: string; repo: string; branch?: string; root: string; statuses: readonly WorkflowStatus[] }) {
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
    return {
      counts: countProgress(loaded.map((p) => summaryStatus(summaries[p], statuses)), statuses),
      loaded: loaded.length,
      total: allPaths.length,
      capped: allPaths.length > MAX_LIST_SUMMARY_PAGES,
    }
  }, [listing, summaries, statuses])

  const locale = useLocale()
  // One row per page already read (no extra requests), in the order of the list.
  const downloadPagesCsv = () => {
    if (!listing) return
    const rows: GeneticPageRow[] = []
    for (const b of listing.books) {
      for (const p of b.meta.pages) {
        const path = pagePath(b.name, p)
        const s = summaries[path]
        if (!s) continue
        rows.push({ book: b.name, path, status: summaryStatus(s, statuses), by: s.statusChange?.by ?? s.statusChange?.who, at: s.statusChange?.when })
      }
    }
    downloadCsv(
      geneticPagesCsv(rows, { statusLabel: text.labels.plain, editorUrl: (path) => absoluteEditorUrl(locale, owner, repo, path, branch) }),
      csvFileName(repo, new Date()),
    )
  }
  const csvCapped = listing !== null && listing.books.reduce((n, b) => n + b.meta.pages.length, 0) > MAX_LIST_SUMMARY_PAGES
  const csvButton = (
    <CsvButton
      onClick={downloadPagesCsv}
      disabled={summaryTotal === 0 || Object.keys(summaries).length < summaryTotal}
      title={csvCapped ? t('downloadCsvCapped', { count: MAX_LIST_SUMMARY_PAGES }) : undefined}
    />
  )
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
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">{t('books')}</h1>
          <p className="text-sm text-[var(--ds-fg-muted)]">{t('booksIntro')}</p>
        </div>
        {listing && !empty && (
          <div className="flex flex-wrap items-center gap-2">
            {csvButton}
            {!showForm && addButton}
          </div>
        )}
      </div>
      {listing && !empty && summaryTotal > 0 && (
        <section
          className="rounded-lg border border-[var(--ds-border)] bg-[var(--ds-bg)] px-4 py-3 flex flex-col gap-2"
          data-testid="books-progress"
        >
          {repoProgress ? (
            <>
              <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 text-sm">
                <span className="font-medium">
                  {text.pages(repoProgress.counts)}
                </span>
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
        </section>
      )}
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
        <ul className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
          {listing.books.map((b) => {
            const firstPath = b.meta.pages[0] ? pagePath(b.name, b.meta.pages[0]) : undefined
            const loadedPages = b.meta.pages.map((p) => summaries[pagePath(b.name, p)]).filter((s): s is PageSummary => Boolean(s))
            const bookProgress = loadedPages.length > 0 ? countProgress(loadedPages.map((s) => summaryStatus(s, statuses)), statuses) : null
            const lastChange = latestStatusChange(loadedPages.map((s) => (s.statusChange ? { by: s.statusChange.by ?? s.statusChange.who, at: s.statusChange.when } : null)))
            return (
              <li key={b.name}>
                <Link href={booksHref(owner, repo, b.name, branch)} className={cardClass}>
                  <BookCover owner={owner} repo={repo} branch={branch} book={b} graphic={firstPath ? summaries[firstPath]?.graphic : undefined} />
                  <div className="p-3 flex flex-col gap-1 border-t border-[var(--ds-border)]">
                    <span className="font-medium leading-snug line-clamp-2 group-hover:text-[var(--ds-primary)]">{b.meta.title}</span>
                    {(b.meta.holder || b.meta.shelfmark) && (
                      <span className="text-xs text-[var(--ds-fg-muted)] truncate">{[b.meta.holder, b.meta.shelfmark].filter(Boolean).join(' · ')}</span>
                    )}
                    <div className="flex items-center justify-between gap-2 text-xs text-[var(--ds-fg-muted)]">
                      <span>{t('pageCount', { count: b.meta.pages.length })}</span>
                      {bookProgress && (
                        <span className="font-medium text-[var(--ds-fg)]">
                          {text.short(bookProgress, b.meta.pages.length)}
                        </span>
                      )}
                    </div>
                    {bookProgress && <ProgressBar progress={bookProgress} statuses={statuses} total={b.meta.pages.length} compact />}
                    {lastChange && <StatusChangeLabel by={lastChange.by} at={lastChange.at} />}
                  </div>
                </Link>
              </li>
            )
          })}
          {listing.broken.map((b) => (
            <li key={b.name} className="p-3 rounded-lg border border-red-300 bg-red-50 text-sm text-red-800 dark:bg-red-950 dark:text-red-200 break-words">
              <span className="font-medium">{b.name}</span>
              <span className="block text-xs mt-1">{b.error}</span>
            </li>
          ))}
        </ul>
      )}
    </>
  )
}

// ------------------------------------------------- book list, one file per book

/** 'all', 'unset' (no status), '__unknown' (a status not in the list), or a status id of the list. */
type FileBookFilter = string
const UNKNOWN_FILTER = '__unknown'

/** Books of an OCR repository where one TEI file is one book, read from the index (read only). */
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
  /** `"assignment": true` in the config: the assignee column, filter and bulk assignment (docs/plans/workflow-status.md (c)). */
  assignment?: boolean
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
  useEffect(() => {
    let cancelled = false
    if (canAssign) void listCollaborators(owner, repo).then((c) => !cancelled && setCollaborators(c))
    return () => {
      cancelled = true
    }
  }, [canAssign, owner, repo])
  const locale = useLocale()
  const text = useProgressTexts(statuses)
  const statusLabel = text.labels.label
  const te = useTranslations('BookErrors')
  const [index, setIndex] = useState<BooksIndex | null | undefined>(undefined)
  // The error itself, translated when shown, so loading does not depend on the translator.
  const [error, setError] = useState<unknown>(null)
  const [filter, setFilter] = useState<FileBookFilter>('all')
  const [query, setQuery] = useState('')
  const [sort, setSort] = useState<'shelf' | 'changed'>('shelf')
  // The status marked `credit` in the config: the list shows who set it last, and can be filtered by that person.
  const creditStatus = statuses.find((s) => s.credit)
  const [person, setPerson] = useState('')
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

  const rows = useMemo(
    () => (index ? Object.entries(index.books).sort(([a], [b]) => compareBookNames(a, b)) : []),
    [index],
  )
  const counts = useMemo(() => {
    const tally = countBookStatuses(rows.map(([, e]) => e), statuses)
    return { ...tally, finished: finishedCount(tally, statuses), percent: finishedPercent(tally, statuses) }
  }, [rows, statuses])
  const people = useMemo(() => {
    if (!creditStatus) return []
    const set = new Set<string>()
    for (const [, e] of rows) {
      const by = e.stages?.[creditStatus.id]?.by
      if (by) set.add(by)
    }
    return [...set].sort((a, b) => a.localeCompare(b))
  }, [rows, creditStatus])
  const assignees = useMemo(() => {
    if (!assignment) return []
    return [...new Set(rows.map(([, e]) => e.assignee).filter((a): a is string => !!a))].sort((a, b) => a.localeCompare(b))
  }, [rows, assignment])
  const visible = useMemo(() => {
    const q = query.trim().toLowerCase()
    const matched = rows.filter(([name, e]) => {
      if (assignment && assigneeFilter) {
        if (assigneeFilter === '__none' ? !!e.assignee : e.assignee !== assigneeFilter) return false
      }
      if (creditStatus && person && e.stages?.[creditStatus.id]?.by !== person) return false
      if (filter === 'unset') {
        if (e.status) return false
      } else if (filter === UNKNOWN_FILTER) {
        if (!e.status || statusIndexOf(statuses, e.status) >= 0) return false
      } else if (filter !== 'all' && e.status !== filter) {
        return false
      }
      return !q || name.toLowerCase().includes(q) || e.title.toLowerCase().includes(q)
    })
    if (sort === 'changed') {
      // Most recent status change first; books never changed keep shelf order at the end.
      const at = (e: (typeof rows)[number][1]) => (e.statusAt ? Date.parse(e.statusAt) || 0 : 0)
      return [...matched].sort(([, a], [, b]) => at(b) - at(a))
    }
    return matched
  }, [rows, filter, query, sort, statuses, creditStatus, person, assignment, assigneeFilter])

  // The rows as on screen: filtered and sorted. Only the index is read, so no request is made.
  const downloadBooksCsv = () =>
    downloadCsv(
      ocrBooksCsv(visible, {
        statusLabel: text.labels.plain,
        editorUrl: (file) => absoluteEditorUrl(locale, owner, repo, file, branch),
        creditStatus: creditStatus?.id,
        assignment,
      }),
      csvFileName(repo, new Date()),
    )

  // Assign the selected books in ONE commit (every changed book file and the index).
  const assignSelected = async (assignee: Assignee | null) => {
    if (!login || !index) return
    const names = visible.filter(([name]) => selected.has(name)).map(([name]) => name)
    if (names.length === 0) return
    setAssigning(true)
    setAssignNote(null)
    try {
      const paths = names.map((n) => index.books[n].file)
      const written = await setFileBookAssignments(owner, repo, paths, assignee, { dir: config.dir, index: config.index, branch, login })
      const done = names.filter((n) => written[index.books[n].file])
      // Show it at once: the committed entries differ only in `assignee` and `updated`.
      setIndex((prev) => {
        if (!prev) return prev
        const books = { ...prev.books }
        for (const n of done) {
          const { assignee: _old, ...rest } = books[n]
          void _old
          const text = assignee?.login ?? assignee?.name
          books[n] = { ...rest, ...(text ? { assignee: text } : {}) }
        }
        return { ...prev, books }
      })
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
  const visibleNames = visible.map(([name]) => name)
  const allShownSelected = visibleNames.length > 0 && visibleNames.every((n) => selected.has(n))
  const selectedShown = visibleNames.filter((n) => selected.has(n)).length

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
        <>
          <section
            className="rounded-lg border border-[var(--ds-border)] bg-[var(--ds-bg)] px-4 py-3 flex flex-col gap-2.5"
            data-testid="file-books-progress"
          >
            <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 text-sm">
              <span className="font-medium">
                {text.books(counts)}
              </span>
            </div>
            <ProgressBar progress={counts} statuses={statuses} />
            <div className="flex flex-wrap items-center gap-1.5 text-xs" role="group" aria-label={t('filterAll')}>
              {['all', 'unset', ...statuses.map((s) => s.id), ...(counts.unknown > 0 ? [UNKNOWN_FILTER] : [])].map((f) => {
                const active = filter === f
                const count = f === 'all' ? counts.total : f === 'unset' ? counts.unset : f === UNKNOWN_FILTER ? counts.unknown : counts.byId[f]
                return (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setFilter(f)}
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
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={t('searchBooks')}
                className={`${inputClass} pl-8`}
              />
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
            <span className="ml-auto">
              <CsvButton onClick={downloadBooksCsv} disabled={visible.length === 0} />
            </span>
          </div>
          {canAssign && (
            <div className="flex flex-wrap items-center gap-3 rounded border border-[var(--ds-border)] bg-[var(--ds-surface)] px-3 py-2" data-testid="file-books-assign-bar">
              <span className="text-sm" data-testid="file-books-selected-count">{t('selectedCount', { count: selectedShown })}</span>
              <AssigneeChooser
                collaborators={collaborators}
                busy={assigning}
                applyLabel={t('assignSelected', { count: selectedShown })}
                onApply={assignSelected}
              />
              {selectedShown === 0 && <span className="text-xs text-[var(--ds-fg-muted)]">{t('selectBooksFirst')}</span>}
            </div>
          )}
          {assignNote && (
            <p className={`text-sm ${assignNote.kind === 'error' ? 'text-red-600' : 'text-[var(--ds-fg-muted)]'}`} role="status" data-testid="file-books-assign-note">
              {assignNote.text}
            </p>
          )}
          {visible.length === 0 ? (
            <p className="text-sm text-[var(--ds-fg-muted)]">{t('noMatchingBooks')}</p>
          ) : (
            <div className="overflow-x-auto rounded-lg border border-[var(--ds-border)]">
              <table className="w-full text-sm" data-testid="file-books-table">
                <thead className="bg-[var(--ds-surface)] text-xs text-[var(--ds-fg-muted)] text-left">
                  <tr>
                    {canAssign && (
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
                    <th className="px-3 py-2 font-medium whitespace-nowrap">{t('shelfNumber')}</th>
                    <th className="px-3 py-2 font-medium">{t('bookTitle')}</th>
                    <th className="px-3 py-2 font-medium text-right whitespace-nowrap">{t('pages')}</th>
                    <th className="px-3 py-2 font-medium whitespace-nowrap">{t('status')}</th>
                    <th className="px-3 py-2 font-medium whitespace-nowrap">{t('statusChanged')}</th>
                    {assignment && <th className="px-3 py-2 font-medium whitespace-nowrap" data-testid="file-books-assignee-head">{t('assignee')}</th>}
                    {creditStatus && <th className="px-3 py-2 font-medium whitespace-nowrap" data-testid="file-books-credit-head">{statusLabel(creditStatus.id)}</th>}
                  </tr>
                </thead>
                <tbody>
                  {visible.map(([name, e]) => (
                    <tr key={name} className="border-t border-[var(--ds-border)] hover:bg-[var(--ds-surface)]">
                      {canAssign && (
                        <td className="px-3 py-2">
                          <input
                            type="checkbox"
                            aria-label={t('selectBook', { name })}
                            checked={selected.has(name)}
                            onChange={(ev) => setSelected((prev) => { const next = new Set(prev); if (ev.target.checked) next.add(name); else next.delete(name); return next })}
                            data-testid="file-books-select"
                          />
                        </td>
                      )}
                      <td className="px-3 py-2 font-mono whitespace-nowrap">
                        <Link href={editorHref(owner, repo, e.file, branch)} className="inline-flex items-center gap-1.5 text-[var(--ds-primary)] hover:underline">
                          <FileText aria-hidden className="w-3.5 h-3.5" />
                          {name}
                        </Link>
                        {(() => {
                          const bm = bookmarks[bookmarkKey({ owner, repo, branch, path: e.file })]
                          if (!bm || bm.page < 2 || (e.pages > 0 && bm.page > e.pages)) return null
                          return (
                            <Link
                              href={`${editorHref(owner, repo, e.file, branch)}&page=${bm.page}`}
                              className="ml-2 text-xs text-[var(--ds-primary)] hover:underline font-sans"
                              title={t('continueFromTitle', { page: bm.page, date: new Date(bm.at).toLocaleDateString() })}
                              data-testid="book-continue"
                            >
                              {t('continueFrom', { page: bm.page })}
                            </Link>
                          )
                        })()}
                      </td>
                      <td className="px-3 py-2">{e.title}</td>
                      <td className="px-3 py-2 text-right tabular-nums whitespace-nowrap">
                        {e.pages > 0 ? e.pages : <span className="text-xs text-[var(--ds-fg-muted)]">{t('noTextYet')}</span>}
                      </td>
                      <td className="px-3 py-2">
                        <StatusBadge
                          status={e.status ?? null}
                          stage={statusStageOf(statuses, e.status)}
                          middleRank={middleRankOf(statuses, e.status)}
                          label={statusLabel(e.status)}
                        />
                      </td>
                      <td className="px-3 py-2 max-w-48">
                        {e.statusAt ? (
                          <StatusChangeLabel by={e.statusBy} at={e.statusAt} className="flex-wrap" />
                        ) : (
                          <span className="text-[11px] text-[var(--ds-fg-muted)]">—</span>
                        )}
                      </td>
                      {assignment && (
                        <td className="px-3 py-2 whitespace-nowrap" data-testid="file-books-assignee">
                          {e.assignee ?? <span className="text-[11px] text-[var(--ds-fg-muted)]">—</span>}
                        </td>
                      )}
                      {creditStatus && (
                        <td className="px-3 py-2 max-w-48" data-testid="file-books-credit">
                          {e.stages?.[creditStatus.id] ? (
                            <StatusChangeLabel by={e.stages[creditStatus.id].by || undefined} at={e.stages[creditStatus.id].at} className="flex-wrap" />
                          ) : (
                            <span className="text-[11px] text-[var(--ds-fg-muted)]">—</span>
                          )}
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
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
}: {
  owner: string
  repo: string
  branch?: string
  name: string
  folder: string
  statuses: readonly WorkflowStatus[]
}) {
  const t = useTranslations('Books')
  const text = useProgressTexts(statuses)
  const tTrial = useTranslations('Trial')
  const readOnly = isReadOnly(useRepoAccess(owner, repo))
  const te = useTranslations('BookErrors')
  const [book, setBook] = useState<BookDetail | null>(null)
  const [summaries, setSummaries] = useState<Record<string, PageSummary>>({})
  const [statusFilter, setStatusFilter] = useState<string>('all')
  const [error, setError] = useState<string | null>(null)
  const [adding, setAdding] = useState(false)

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
      </div>
    )
    return (
      <li key={p.path}>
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
        {book.pages.length > 0 && addPagesButton}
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
              <div className="flex flex-wrap items-center gap-1.5 text-xs" role="group" aria-label={t('filterAll')}>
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
              </div>
            </section>
          )}
          <p className="text-xs text-[var(--ds-fg-muted)] -mt-2">{t('openPageHint')}</p>
          {filteredPages.length === 0 ? (
            <p className="text-sm text-[var(--ds-fg-muted)] py-6 text-center">{t('noMatchingPages')}</p>
          ) : (
            <ol className={grid}>{filteredPages.map(({ page, index }) => card(page, index))}</ol>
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
