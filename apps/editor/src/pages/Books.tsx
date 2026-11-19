// Book view for book-based modes (docs/plans/editor-modes.md, Stage 2).
//   /books?owner=&repo=          books in the repository, "add book"
//   /books?owner=&repo=&book=    pages of one book, "add pages"
// Only repositories whose .tei-editor.json says "genetic" are shown here, so
// nothing is ever written into an OCR (Toyo Bunko) repository from this page.

import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import { useTranslations } from 'use-intl'
import { useSession, signIn } from '@/lib/session'
import { useSearchParams } from '@/src/navigation'
import { Link, useRouter } from '@/src/i18n/navigation'
import { SimpleHeader } from '@/components/layout/SimpleHeader'
import { resolveEditorMode, type EditorModeConfig } from '@/lib/editor-mode'
import { isValidName, slugify, type PageSummary } from '@/lib/books'
import {
  createBook,
  getBook,
  getPageSummary,
  listBooks,
  mapLimit,
  type BookDetail,
  type BookListing,
} from '@/lib/book-store'
import { fetchManifest } from '@/lib/page-image'
import { PageThumbnail } from '@/components/books/PageThumbnail'
import { AddPagesDialog } from '@/components/books/AddPagesDialog'

const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e))
const inputClass =
  'w-full px-2 py-1.5 text-sm border border-[var(--ds-border)] rounded bg-[var(--ds-bg)] text-[var(--ds-fg)]'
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
      (e) => !cancelled && setMode({ key, error: errorText(e) }),
    )
    return () => {
      cancelled = true
    }
  }, [status, owner, repo, key, attempt])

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
    <nav aria-label="breadcrumb" className="text-sm text-[var(--ds-fg-muted)] flex flex-wrap gap-1">
      <Link href={`/github?${new URLSearchParams({ owner, repo }).toString()}`} className="underline">
        {owner}/{repo}
      </Link>
      <span>/</span>
      {book ? (
        <>
          <Link href={booksHref(owner, repo)} className="underline">
            {t('books')}
          </Link>
          <span>/</span>
          <span>{book}</span>
        </>
      ) : (
        <span>{t('books')}</span>
      )}
    </nav>
  )
}

// ------------------------------------------------------------------ book list

function BookList({ owner, repo }: { owner: string; repo: string }) {
  const t = useTranslations('Books')
  const [listing, setListing] = useState<BookListing | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [showForm, setShowForm] = useState(false)

  const load = useCallback(() => {
    setError(null)
    setListing(null)
    listBooks(owner, repo).then(setListing, (e) => setError(errorText(e)))
  }, [owner, repo])
  useEffect(load, [load])

  return (
    <>
      <Breadcrumbs owner={owner} repo={repo} />
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-lg font-semibold">{t('books')}</h1>
        <button type="button" className={buttonClass} onClick={() => setShowForm((v) => !v)}>
          {t('addBook')}
        </button>
      </div>
      {showForm && listing && (
        <AddBookForm owner={owner} repo={repo} taken={new Set([...listing.books.map((b) => b.name), ...listing.broken.map((b) => b.name)])} />
      )}
      {error && <ErrorBox message={error} onRetry={load} />}
      {!listing && !error && <p>{t('loading')}</p>}
      {listing && listing.books.length === 0 && listing.broken.length === 0 && <p>{t('noBooks')}</p>}
      {listing && (
        <ul className="flex flex-col divide-y divide-[var(--ds-border)] border border-[var(--ds-border)] rounded">
          {listing.books.map((b) => (
            <li key={b.name}>
              <Link href={booksHref(owner, repo, b.name)} className="flex items-baseline gap-3 px-3 py-2 hover:bg-[var(--ds-surface)]">
                <span className="font-medium">{b.meta.title}</span>
                <span className="text-sm text-[var(--ds-fg-muted)]">{[b.meta.holder, b.meta.shelfmark].filter(Boolean).join(', ')}</span>
                <span className="ml-auto text-sm text-[var(--ds-fg-muted)]">{t('pageCount', { count: b.meta.pages.length })}</span>
              </Link>
            </li>
          ))}
          {listing.broken.map((b) => (
            <li key={b.name} className="px-3 py-2 text-sm text-red-700">
              {b.name}: {b.error}
            </li>
          ))}
        </ul>
      )}
    </>
  )
}

function AddBookForm({ owner, repo, taken }: { owner: string; repo: string; taken: Set<string> }) {
  const t = useTranslations('Books')
  const router = useRouter()
  const [manifest, setManifest] = useState('')
  const [title, setTitle] = useState('')
  const [holder, setHolder] = useState('')
  const [shelfmark, setShelfmark] = useState('')
  const [name, setName] = useState('')
  const [nameEdited, setNameEdited] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const suggested = slugify(shelfmark || title)
  const folder = nameEdited ? name : suggested
  const nameProblem = !folder ? null : !isValidName(folder) ? t('nameInvalid') : taken.has(folder) ? t('nameTaken') : null

  const readManifest = async () => {
    setBusy(true)
    setError(null)
    try {
      const m = await fetchManifest(manifest)
      if (!title && m.label) setTitle(m.label)
    } catch (e) {
      setError(errorText(e))
    } finally {
      setBusy(false)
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
      setError(errorText(err))
      setBusy(false)
    }
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-3 p-3 border border-[var(--ds-border)] rounded bg-[var(--ds-surface)]">
      <label className="flex flex-col gap-1 text-sm">
        {t('manifestUrlOptional')}
        <div className="flex gap-2">
          <input className={inputClass} value={manifest} onChange={(e) => setManifest(e.target.value)} placeholder="https://…/manifest.json" />
          <button type="button" className={subtleButton} disabled={!manifest || busy} onClick={readManifest}>
            {t('readTitle')}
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
          <input className={inputClass} value={holder} onChange={(e) => setHolder(e.target.value)} placeholder="Bibliothèque de Genève" />
        </label>
        <label className="flex-1 flex flex-col gap-1 text-sm">
          {t('shelfmark')}
          <input className={inputClass} value={shelfmark} onChange={(e) => setShelfmark(e.target.value)} placeholder="Ms. fr. 225" />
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
      <div>
        <button type="submit" className={buttonClass} disabled={busy || !title.trim() || !folder || Boolean(nameProblem)}>
          {busy ? t('saving') : t('createBook')}
        </button>
      </div>
    </form>
  )
}

// ------------------------------------------------------------------ one book

function BookPage({ owner, repo, name }: { owner: string; repo: string; name: string }) {
  const t = useTranslations('Books')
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
      (e) => !cancelled && setError(errorText(e)),
    )
    return () => {
      cancelled = true
    }
  }, [owner, repo, name])
  useEffect(load, [load])

  const usedCanvases = useMemo(
    () => new Set(Object.values(summaries).flatMap((s) => (s.canvas ? [s.canvas] : []))),
    [summaries],
  )

  if (error) {
    return (
      <>
        <Breadcrumbs owner={owner} repo={repo} book={name} />
        <ErrorBox message={error} onRetry={load} />
      </>
    )
  }
  if (!book) {
    return (
      <>
        <Breadcrumbs owner={owner} repo={repo} book={name} />
        <p>{t('loading')}</p>
      </>
    )
  }
  const allSummarized = book.pages.every((p) => p.missing || summaries[p.path])

  const row = (p: { name: string; path: string; missing?: boolean }, n?: number) => {
    const s = summaries[p.path]
    return (
      <li key={p.path} className="flex items-center gap-3 px-3 py-2">
        <span className="w-8 text-right text-sm text-[var(--ds-fg-muted)]">{n ?? ''}</span>
        <PageThumbnail owner={owner} repo={repo} book={book.name} graphic={s?.graphic} alt={p.name} />
        <div className="flex-1 min-w-0">
          {p.missing ? (
            <span className="text-red-700">{p.name}</span>
          ) : (
            <Link href={editorHref(owner, repo, p.path)} className="font-medium text-[var(--ds-primary)] underline">
              {p.name}
            </Link>
          )}
          <div className="text-xs text-[var(--ds-fg-muted)] truncate">
            {p.missing ? t('pageFileMissing') : (s?.title ?? '')}
          </div>
        </div>
        {s?.canvas && <span className="text-[10px] px-1 rounded border border-[var(--ds-border)]">IIIF</span>}
      </li>
    )
  }

  return (
    <>
      <Breadcrumbs owner={owner} repo={repo} book={name} />
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold">{book.meta.title}</h1>
          <p className="text-sm text-[var(--ds-fg-muted)]">
            {[book.meta.holder, book.meta.shelfmark].filter(Boolean).join(', ')}
            {book.meta.manifest && (
              <>
                {' · '}
                <a href={book.meta.manifest} target="_blank" rel="noreferrer" className="underline">
                  IIIF manifest
                </a>
              </>
            )}
          </p>
        </div>
        {/* Wait for the page summaries so already-added canvases are marked. */}
        <button type="button" className={buttonClass} disabled={!allSummarized} onClick={() => setAdding(true)}>
          {t('addPagesButton')}
        </button>
      </div>
      {book.pages.length === 0 ? (
        <p>{t('noPages')}</p>
      ) : (
        <ol className="flex flex-col divide-y divide-[var(--ds-border)] border border-[var(--ds-border)] rounded">
          {book.pages.map((p, i) => row(p, i + 1))}
        </ol>
      )}
      {book.unlisted.length > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className="font-semibold text-sm">{t('unlistedTitle')}</h2>
          <p className="text-xs text-[var(--ds-fg-muted)]">{t('unlistedHint')}</p>
          <ul className="flex flex-col divide-y divide-[var(--ds-border)] border border-[var(--ds-border)] rounded">
            {book.unlisted.map((p) => row(p))}
          </ul>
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
