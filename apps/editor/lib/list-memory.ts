/** What the book list looked like when it was left, for the way back. Kept for this tab only. */
export interface ListMemory {
  filters: string[]
  scroll: number
}

const keyOf = (list: string) => `tei-editor-book-list:${list}`

export function readListMemory(list: string): ListMemory {
  try {
    const v = JSON.parse(sessionStorage.getItem(keyOf(list)) ?? 'null')
    return {
      filters: Array.isArray(v?.filters) ? v.filters.filter((f: unknown) => typeof f === 'string') : [],
      scroll: typeof v?.scroll === 'number' && v.scroll > 0 ? v.scroll : 0,
    }
  } catch {
    return { filters: [], scroll: 0 }
  }
}

export function writeListMemory(list: string, change: Partial<ListMemory>) {
  try {
    sessionStorage.setItem(keyOf(list), JSON.stringify({ ...readListMemory(list), ...change }))
  } catch {
    // sessionStorage unavailable: the list opens as usual next time.
  }
}
