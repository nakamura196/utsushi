// Book view for book-based modes (docs/plans/editor-modes.md, Stage 2).
//   /books?owner=&repo=          books in the repository, "add book"
//   /books?owner=&repo=&book=    pages of one book, "add pages"
// Only repositories whose .tei-editor.json says "genetic" are shown here, so
// nothing is ever written into an OCR (Toyo Bunko) repository from this page.

import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import { useTranslations } from 'use-intl'
import { errorText } from '@/lib/error-text'
import { BookOpen, ChevronRight, ExternalLink, ImagePlus, Library, Plus } from 'lucide-react'
import { useSession, signIn } from '@/lib/session'
import { useSearchParams } from '@/src/navigation'
import { Link, useRouter } from '@/src/i18n/navigation'
import { SimpleHeader } from '@/components/layout/SimpleHeader'
import { resolveEditorMode, type EditorModeConfig } from '@/lib/editor-mode'
import { isValidName, pageDisplay, pagePath, slugify, type PageSummary } from '@/lib/books'
import {
  createBook,
  getBook,
  getPageSummary,
  listBooks,
  mapLimit,
  type BookDetail,
  type BookEntry,
  type BookListing,
} from '@/lib/book-store'
import { fetchManifest } from '@/lib/page-image'
import { PageThumbnail } from '@/components/books/PageThumbnail'
import { AddPagesDialog } from '@/components/books/AddPagesDialog'

const inputClass =
  'w-full px-2 py-1.5 text-sm border border-[var(--ds-border)] rounded bg-[var(--ds-bg)] text-[var(--ds-fg)] placeholder:text-[var(--ds-fg-muted)] placeholder:opacity-70'
const buttonClass =
  'px-3 py-1.5 text-sm rounded bg-[var(--ds-primary)] text-white hover:bg-[var(--ds-primary-hover)] disabled:opacity-50 cursor-pointer disabled:cursor-not-allowed'
const subtleButton =
  'px-3 py-1.5 text-sm rounded border border-[var(--ds-border)] hover:bg-[var(--ds-surface)] cursor-pointer disabled:opacity-50'

export const booksHref = (owner: string, repo: string, book?: string) => {
  const q = new URLSearchParams({ owner, repo })
  if (book) q.set('book', book)
  return `/books?${q.toString()}`
}
const editorHref = (owner: string, repo: string, path: string) =>
  `/editor?${new URLSearchParams({ gh_owner: owner, gh_repo: repo, gh_path: path }).toString()}`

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
  const [mode, setMode] = useState<{ key: string; config?: EditorModeConfig; error?: string } | null>(null)
  const [attempt, setAttempt] = useState(0)
  const key = `${owner}/${repo}`

  useEffect(() => {
    if (status !== 'authenticated' || !owner || !repo) return
    let cancelled = false
    resolveEditorMode(owner, repo).then(
      (config) => !cancelled && setMode({ key, config }),
      (e) => !cancelled && setMode({ key, error: errorText(e, te) }),
    )
    return () => {
      cancelled = true
    }
  }, [status, owner, repo, key, attempt, te])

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
  if (status !== 'authenticated') {
    return (
      <Shell>
        <p>{t('signInRequired')}</p>
        <div>
          <button type="button" className={buttonClass} onClick={() => signIn('github')}>
            {t('signIn')}
          </button>
        </div>
      </Shell>
    )
  }
  if (!mode || mode.key !== key) return <Shell>{t('loading')}</Shell>
  if (mode.error) {
    return (
      <Shell>
        <ErrorBox message={mode.error} onRetry={() => setAttempt((n) => n + 1)} />
      </Shell>
    )
  }
  if (mode.config?.mode !== 'genetic') {
    return (
      <Shell>
        <p>{t('notBookRepository', { repo: key })}</p>
        <Link href={`/github?${new URLSearchParams({ owner, repo }).toString()}`} className="text-[var(--ds-primary)] underline">
          {t('backToGitHub')}
        </Link>
      </Shell>
    )
  }
  return <Shell>{book ? <BookPage owner={owner} repo={repo} name={book} /> : <BookList owner={owner} repo={repo} />}</Shell>
}

function Breadcrumbs({ owner, repo, book }: { owner: string; repo: string; book?: string }) {
  const t = useTranslations('Books')
  return (
    <nav aria-label="breadcrumb" className="text-xs text-[var(--ds-fg-muted)] flex flex-wrap items-center gap-1">
      <Link href={`/github?${new URLSearchParams({ owner, repo }).toString()}`} className="hover:underline">
        {owner}/{repo}
      </Link>
      <ChevronRight aria-hidden className="w-3 h-3" />
      {book ? (
        <>
          <Link href={booksHref(owner, repo)} className="hover:underline">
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

// ------------------------------------------------------------------ book list

/** The first page's image stands in for a cover. */
function BookCover({ owner, repo, book }: { owner: string; repo: string; book: BookEntry }) {
  const first = book.meta.pages[0]
  const [graphic, setGraphic] = useState<string | undefined>(undefined)
  useEffect(() => {
    if (!first) return
    let cancelled = false
    getPageSummary(owner, repo, pagePath(book.name, first)).then(
      (s) => !cancelled && setGraphic(s.graphic),
      () => {},
    )
    return () => {
      cancelled = true
    }
  }, [owner, repo, book.name, first])
  if (!first) {
    return (
      <div className="w-full aspect-[3/4] flex items-center justify-center bg-[var(--ds-surface)] text-[var(--ds-fg-muted)]">
        <BookOpen aria-hidden className="w-10 h-10 opacity-50" />
      </div>
    )
  }
  return <PageThumbnail owner={owner} repo={repo} book={book.name} graphic={graphic} alt="" className="w-full aspect-[3/4]" px={400} />
}

function BookList({ owner, repo }: { owner: string; repo: string }) {
  const t = useTranslations('Books')
  const te = useTranslations('BookErrors')
  const [listing, setListing] = useState<BookListing | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [showForm, setShowForm] = useState(false)

  const load = useCallback(() => {
    setError(null)
    setListing(null)
    listBooks(owner, repo).then(setListing, (e) => setError(errorText(e, te)))
  }, [owner, repo, te])
  useEffect(load, [load])

  const empty = listing !== null && listing.books.length === 0 && listing.broken.length === 0
  const addButton = (
    <button type="button" className={`${buttonClass} inline-flex items-center gap-1.5`} onClick={() => setShowForm(true)}>
      <Plus aria-hidden className="w-4 h-4" />
      {t('addBook')}
    </button>
  )

  return (
    <>
      <Breadcrumbs owner={owner} repo={repo} />
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">{t('books')}</h1>
          <p className="text-sm text-[var(--ds-fg-muted)]">{t('booksIntro')}</p>
        </div>
        {listing && !empty && !showForm && addButton}
      </div>
      {showForm && listing && (
        <AddBookForm
          owner={owner}
          repo={repo}
          taken={new Set([...listing.books.map((b) => b.name), ...listing.broken.map((b) => b.name)])}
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
          {listing.books.map((b) => (
            <li key={b.name}>
              <Link href={booksHref(owner, repo, b.name)} className={cardClass}>
                <BookCover owner={owner} repo={repo} book={b} />
                <div className="p-3 flex flex-col gap-0.5 border-t border-[var(--ds-border)]">
                  <span className="font-medium leading-snug line-clamp-2 group-hover:text-[var(--ds-primary)]">{b.meta.title}</span>
                  {(b.meta.holder || b.meta.shelfmark) && (
                    <span className="text-xs text-[var(--ds-fg-muted)] truncate">{[b.meta.holder, b.meta.shelfmark].filter(Boolean).join(' · ')}</span>
                  )}
                  <span className="text-xs text-[var(--ds-fg-muted)]">{t('pageCount', { count: b.meta.pages.length })}</span>
                </div>
              </Link>
            </li>
          ))}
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

function AddBookForm({ owner, repo, taken, onCancel }: { owner: string; repo: string; taken: Set<string>; onCancel: () => void }) {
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
      await createBook(owner, repo, folder, {
        title: title.trim(),
        holder: holder.trim() || undefined,
        shelfmark: shelfmark.trim() || undefined,
        manifest: manifest.trim() || undefined,
      })
      router.push(booksHref(owner, repo, folder))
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

function BookPage({ owner, repo, name }: { owner: string; repo: string; name: string }) {
  const t = useTranslations('Books')
  const te = useTranslations('BookErrors')
  const [book, setBook] = useState<BookDetail | null>(null)
  const [summaries, setSummaries] = useState<Record<string, PageSummary>>({})
  const [error, setError] = useState<string | null>(null)
  const [adding, setAdding] = useState(false)

  const load = useCallback(() => {
    let cancelled = false
    setError(null)
    setBook(null)
    setSummaries({})
    getBook(owner, repo, name).then(
      async (b) => {
        if (cancelled) return
        setBook(b)
        // Each page's image and canvas live in its TEI; read them a few at a time.
        const paths = [...b.pages.filter((p) => !p.missing), ...b.unlisted].map((p) => p.path)
        await mapLimit(paths, 6, async (path) => {
          const s = await getPageSummary(owner, repo, path).catch(() => ({}))
          if (!cancelled) setSummaries((prev) => ({ ...prev, [path]: s }))
        })
      },
      (e) => !cancelled && setError(errorText(e, te)),
    )
    return () => {
      cancelled = true
    }
  }, [owner, repo, name, te])
  useEffect(load, [load])

  const usedCanvases = useMemo(
    () => new Set(Object.values(summaries).flatMap((s) => (s.canvas ? [s.canvas] : []))),
    [summaries],
  )

  const crumbs = <Breadcrumbs owner={owner} repo={repo} book={book?.meta.title ?? name} />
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

  const card = (p: { name: string; path: string; missing?: boolean }, n?: number) => {
    const s = summaries[p.path]
    const { label, side } = pageDisplay(s?.title, book.meta.title, p.name)
    const picture = (
      <div className="relative">
        <PageThumbnail owner={owner} repo={repo} book={book.name} graphic={s?.graphic} alt="" className="w-full aspect-[3/4]" px={400} />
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
      <div className="p-2.5 flex flex-col gap-0.5 border-t border-[var(--ds-border)]">
        <span className={`text-sm font-medium truncate ${p.missing ? 'text-red-700 dark:text-red-400' : 'group-hover:text-[var(--ds-primary)]'}`} title={label}>
          {s || p.missing ? label : ' '}
        </span>
        <span className="flex items-center gap-1.5 text-[11px] text-[var(--ds-fg-muted)] min-w-0">
          <span className="truncate" title={p.name}>
            {p.missing ? t('pageFileMissing') : p.name}
          </span>
          {s?.canvas && <span className="shrink-0 px-1 rounded border border-[var(--ds-border)]">IIIF</span>}
        </span>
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
          <Link href={editorHref(owner, repo, p.path)} className={cardClass} aria-label={`${n ?? ''} ${label}`.trim()}>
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
    <button type="button" className={`${buttonClass} inline-flex items-center gap-1.5`} disabled={!allSummarized} onClick={() => setAdding(true)}>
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
          <p className="text-xs text-[var(--ds-fg-muted)] -mt-2">{t('openPageHint')}</p>
          <ol className={grid}>{book.pages.map((p, i) => card(p, i + 1))}</ol>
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
