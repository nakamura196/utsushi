import { describe, expect, it } from 'vitest'
import {
  BOOKMARKS_KEY,
  bookmarkKey,
  bookmarkPageIndex,
  parseBookmarks,
  readBookmark,
  readBookmarks,
  withBookmark,
  writeBookmark,
} from '@/lib/bookmarks'

const target = { owner: 'o', repo: 'r', path: 'docs/001-01.xml' }
const memory = () => {
  const m = new Map<string, string>()
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) }
}

describe('bookmarks', () => {
  it('keys by repository, branch and file', () => {
    expect(bookmarkKey(target)).toBe('o/r@:docs/001-01.xml')
    expect(bookmarkKey({ ...target, branch: 'b' })).toBe('o/r@b:docs/001-01.xml')
  })

  it('drops malformed entries and bad JSON', () => {
    expect(parseBookmarks('nope')).toEqual({})
    expect(parseBookmarks(null)).toEqual({})
    expect(parseBookmarks('[]')).toEqual({})
    const map = parseBookmarks(JSON.stringify({ a: { page: 3, at: '2026-12-01T00:00:00Z', line: 'l1' }, b: { page: 0, at: '2026-12-01T00:00:00Z' }, c: { page: 2, at: 'x' }, d: 5 }))
    expect(Object.keys(map)).toEqual(['a'])
    expect(map.a).toEqual({ page: 3, at: '2026-12-01T00:00:00Z', line: 'l1' })
  })

  it('keeps only the most recent books', () => {
    let map = {}
    for (let i = 0; i < 5; i++) map = withBookmark(map, `k${i}`, { page: 1, at: `2026-12-0${i + 1}T00:00:00Z` }, 3)
    expect(Object.keys(map).sort()).toEqual(['k2', 'k3', 'k4'])
    // Updating an old book makes it recent.
    map = withBookmark(map, 'k2', { page: 9, at: '2026-12-09T00:00:00Z' }, 3)
    map = withBookmark(map, 'k5', { page: 1, at: '2026-12-08T00:00:00Z' }, 3)
    expect(Object.keys(map).sort()).toEqual(['k2', 'k4', 'k5'])
  })

  it('writes and reads through a storage', () => {
    const s = memory()
    expect(writeBookmark(target, { page: 37, pageId: 'p37' }, new Date('2026-12-18T01:02:03Z'), s)).toBe(true)
    expect(readBookmark(target, s)).toEqual({ page: 37, pageId: 'p37', at: '2026-12-18T01:02:03.000Z' })
    expect(readBookmark({ ...target, branch: 'x' }, s)).toBeNull()
    expect(Object.keys(readBookmarks(s))).toHaveLength(1)
    expect(s.getItem(BOOKMARKS_KEY)).toBeTruthy()
  })

  it('never throws when storage is missing or broken', () => {
    const broken = { getItem: () => { throw new Error('blocked') }, setItem: () => { throw new Error('blocked') } }
    expect(readBookmarks(broken)).toEqual({})
    expect(readBookmark(target, null)).toBeNull()
    expect(writeBookmark(target, { page: 1 }, new Date(), broken)).toBe(false)
    expect(writeBookmark(target, { page: 1 }, new Date(), null)).toBe(false)
  })

  it('finds the page again by id, else by number, else not at all', () => {
    const ids = ['a', 'b', 'c']
    expect(bookmarkPageIndex({ page: 1, pageId: 'c', at: '' }, ids)).toBe(2)
    expect(bookmarkPageIndex({ page: 2, pageId: 'gone', at: '' }, ids)).toBe(1)
    expect(bookmarkPageIndex({ page: 2, at: '' }, ids)).toBe(1)
    expect(bookmarkPageIndex({ page: 9, at: '' }, ids)).toBeNull()
  })
})
