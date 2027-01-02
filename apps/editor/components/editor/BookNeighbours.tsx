import { useEffect, useMemo, useState, type MouseEvent, type ReactNode } from 'react'
import { ChevronsLeft, ChevronsRight } from 'lucide-react'
import { useTranslations } from 'use-intl'
import { Link } from '@/src/i18n/navigation'
import { readBooksIndex } from '@/lib/book-store'
import { findAdjacentBooks } from '@/lib/bulk-xml'
import { bookNameOf } from '@/lib/ocr-books'

interface OpenBook {
  owner: string
  repo: string
  path: string
  branch?: string
}

// The files of the last book list read, so that going from book to book does not read it again each time.
let lastList: { key: string; paths: string[] } | null = null

/** The query of the link that opens a book in the editor. */
export function bookQuery({ owner, repo, path, branch }: OpenBook): string {
  const q = new URLSearchParams({ gh_owner: owner, gh_repo: repo, gh_path: path })
  if (branch) q.set('gh_branch', branch)
  return q.toString()
}

const nameOf = (path: string) => bookNameOf(path.slice(path.lastIndexOf('/') + 1)) ?? path

/** The name of the open book between links to the books before and after it. Without a readable list, only the name. */
export function BookNeighbours({
  book,
  index,
  reversed = false,
  onLeave,
  children,
}: {
  book: OpenBook
  /** The index file of the book list. */
  index: string
  /** The next book on the left, like the next page (chosen in the settings). */
  reversed?: boolean
  /** Asked before a link is followed; it may stop the click and go there itself later. */
  onLeave: (e: MouseEvent, href: string, name: string) => void
  children: ReactNode
}) {
  const t = useTranslations('Editor')
  const { owner, repo, branch } = book
  const key = [owner, repo, branch ?? '', index].join('\n')
  const [list, setList] = useState(lastList)
  useEffect(() => {
    if (lastList?.key === key) {
      setList(lastList)
      return
    }
    let cancelled = false
    readBooksIndex(owner, repo, index, undefined, branch).then(
      (i) => {
        if (!i) return
        lastList = { key, paths: Object.values(i.books).map((b) => b.file) }
        if (!cancelled) setList(lastList)
      },
      () => {}, // the editor works without it
    )
    return () => {
      cancelled = true
    }
  }, [key, owner, repo, branch, index])
  const { prev, next } = useMemo(() => findAdjacentBooks(list?.key === key ? list.paths : [], book.path), [list, key, book.path])

  const link = (path: string | null, which: 'prev' | 'next', side: 'left' | 'right') => {
    if (!path) return null
    const name = nameOf(path)
    const href = `/editor?${bookQuery({ ...book, path })}`
    const label = t(which === 'prev' ? 'previousBook' : 'nextBook', { name })
    const Icon = side === 'left' ? ChevronsLeft : ChevronsRight
    return (
      <Link
        href={href}
        onClick={(e) => onLeave(e, href, name)}
        title={label}
        aria-label={label}
        data-testid={`${which}-book`}
        className={`flex-none inline-flex items-center gap-0.5 rounded border border-[var(--ds-border)] px-1.5 py-1 text-xs font-normal text-[var(--ds-fg)] transition-colors hover:bg-[var(--ds-surface-2)] ${side === 'right' ? 'flex-row-reverse' : ''}`}
      >
        <Icon aria-hidden className="w-4 h-4" />
        <span className="@max-[61rem]:hidden">{name}</span>
      </Link>
    )
  }
  return (
    <>
      {reversed ? link(next, 'next', 'left') : link(prev, 'prev', 'left')}
      {children}
      {reversed ? link(prev, 'prev', 'right') : link(next, 'next', 'right')}
    </>
  )
}
