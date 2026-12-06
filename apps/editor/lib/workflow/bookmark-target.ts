// Bookmark keys per layout (docs/plans/workflow-status.md (d), Stage 5a). The bookmark is kept per book:
//   OCR      the book file (`docs/001-01.xml`); the bookmark holds the page number and the page's id.
//   genetic  the book folder (`genetic/letters`); the bookmark holds the canvas = the page name as `pageId`.
//            `page` is not used to find the page there (the number is worked out from book.json when shown).

import { bookmarkKey, bookmarkPageIndex, type Bookmark, type BookmarkTarget } from '@/lib/bookmarks'

export function geneticBookmarkTarget(owner: string, repo: string, branch: string | undefined, book: string): BookmarkTarget {
  return { owner, repo, branch, path: book.replace(/^\/+|\/+$/g, '') }
}

/** The key of a genetic book's bookmark (book + canvas is the value, the book the key: one place per book). */
export function geneticBookmarkKey(owner: string, repo: string, branch: string | undefined, book: string): string {
  return bookmarkKey(geneticBookmarkTarget(owner, repo, branch, book))
}

/** The bookmark to store for a genetic page: its name is the canvas. */
export function geneticBookmark(pageName: string): Omit<Bookmark, 'at'> {
  return { page: 1, pageId: pageName }
}

/** The 0-based index of the bookmarked page in the book's page names; null when it is gone. */
export function geneticBookmarkIndex(bm: Bookmark, pageNames: readonly string[]): number | null {
  if (!bm.pageId) return null
  return bookmarkPageIndex({ ...bm, page: 0 }, pageNames) // `page: 0` never matches by number
}

/** The name of a page file `<book>/<page>.xml`. */
export function pageNameOfPath(path: string): string {
  return path.slice(path.lastIndexOf('/') + 1).replace(/\.xml$/i, '')
}
