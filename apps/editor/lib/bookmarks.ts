// A bookmark kept in this browser: where a person stopped in a book (docs/plans/workflow-status.md (d)).
//
// One localStorage entry holds a map from "owner/repo@branch:path" to the page, the selected line and the time.
// Nothing is committed, so no one else sees it and it does not travel to another computer. The latest
// MAX_BOOKMARKS books are kept. Every storage access is wrapped: private windows and blocked site data
// make localStorage throw, and the editor must work without it.

export const BOOKMARKS_KEY = 'utsushi-bookmarks'
export const MAX_BOOKMARKS = 500

export interface Bookmark {
  /** 1-based page number, as in the editor's `page` URL parameter. */
  page: number
  /** The page's id in the file (`TEIPage.id`), to find it again if pages were added or removed. */
  pageId?: string
  /** The selected line (its id in the editor), if any. */
  line?: string
  /** ISO 8601 time of the last move. */
  at: string
}

export interface BookmarkTarget {
  owner: string
  repo: string
  branch?: string
  path: string
}

export type BookmarkMap = Record<string, Bookmark>

type StorageLike = Pick<Storage, 'getItem' | 'setItem'>

export function bookmarkKey(t: BookmarkTarget): string {
  return `${t.owner}/${t.repo}@${t.branch ?? ''}:${t.path}`
}

/** Tolerant parse: anything that is not a well-formed entry is dropped. */
export function parseBookmarks(text: string | null): BookmarkMap {
  if (!text) return {}
  let data: unknown
  try {
    data = JSON.parse(text)
  } catch {
    return {}
  }
  if (typeof data !== 'object' || data === null || Array.isArray(data)) return {}
  const out: BookmarkMap = {}
  for (const [key, raw] of Object.entries(data as Record<string, unknown>)) {
    const b = raw as Record<string, unknown> | null
    if (!b || typeof b !== 'object') continue
    if (typeof b.page !== 'number' || !Number.isInteger(b.page) || b.page < 1) continue
    if (typeof b.at !== 'string' || Number.isNaN(Date.parse(b.at))) continue
    const bm: Bookmark = { page: b.page, at: b.at }
    if (typeof b.pageId === 'string' && b.pageId) bm.pageId = b.pageId
    if (typeof b.line === 'string' && b.line) bm.line = b.line
    out[key] = bm
  }
  return out
}

/** The map with `bookmark` set for `key`; only the `max` most recent books are kept. */
export function withBookmark(map: BookmarkMap, key: string, bookmark: Bookmark, max = MAX_BOOKMARKS): BookmarkMap {
  const all = { ...map, [key]: bookmark }
  const keys = Object.keys(all)
  if (keys.length <= max) return all
  const keep = keys.sort((a, b) => Date.parse(all[b].at) - Date.parse(all[a].at)).slice(0, max)
  return Object.fromEntries(keep.map((k) => [k, all[k]]))
}

/** The page index (0-based) to continue from in a document with these page ids; null when it no longer fits. */
export function bookmarkPageIndex(bm: Bookmark, pageIds: readonly string[]): number | null {
  if (bm.pageId) {
    const i = pageIds.indexOf(bm.pageId)
    if (i >= 0) return i
  }
  return bm.page >= 1 && bm.page <= pageIds.length ? bm.page - 1 : null
}

function defaultStorage(): StorageLike | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null
  } catch {
    return null
  }
}

export function readBookmarks(storage: StorageLike | null = defaultStorage()): BookmarkMap {
  if (!storage) return {}
  try {
    return parseBookmarks(storage.getItem(BOOKMARKS_KEY))
  } catch {
    return {}
  }
}

export function readBookmark(target: BookmarkTarget, storage: StorageLike | null = defaultStorage()): Bookmark | null {
  return readBookmarks(storage)[bookmarkKey(target)] ?? null
}

/** Save the bookmark; returns false when storage is not available (nothing is thrown). */
export function writeBookmark(
  target: BookmarkTarget,
  bookmark: Omit<Bookmark, 'at'>,
  now: Date = new Date(),
  storage: StorageLike | null = defaultStorage(),
): boolean {
  if (!storage) return false
  try {
    const next = withBookmark(readBookmarks(storage), bookmarkKey(target), { ...bookmark, at: now.toISOString() })
    storage.setItem(BOOKMARKS_KEY, JSON.stringify(next))
    return true
  } catch {
    return false
  }
}
