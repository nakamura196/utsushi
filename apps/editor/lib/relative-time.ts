// "3 minutes ago" for recent changes, the date alone for older ones, and the exact date with the
// time zone for the tooltip. Used by the "Last commit" and "Status changed" labels of the book lists.
// Everything is in the viewer's time zone (the browser's).

import { useSyncExternalStore } from 'react'

/** Changes newer than this are shown relative to now. */
const RELATIVE_FOR_MS = 7 * 24 * 60 * 60 * 1000

export interface When {
  /** "3 分前" / "2026/11/12". */
  short: string
  /** "2026年12月5日 14:12:03 PST": the exact date with the time zone. */
  full: string
}

export function formatWhen(at: string, locale: string, now: number): When {
  const date = new Date(at)
  const time = date.getTime()
  if (Number.isNaN(time)) return { short: at, full: at }
  const full = new Intl.DateTimeFormat(locale, { dateStyle: 'long', timeStyle: 'long' }).format(date)
  // A clock a little ahead of the viewer's (the committer's machine) counts as "now".
  const ago = Math.max(0, now - time)
  if (ago >= RELATIVE_FOR_MS) return { short: new Intl.DateTimeFormat(locale, { dateStyle: 'short' }).format(date), full }
  const minutes = Math.floor(ago / 60_000)
  // "1 分以内" / "this minute"; numeric 'always' below so that 1 day is "1 日前", not "昨日" (a calendar day).
  if (minutes < 1) return { short: new Intl.RelativeTimeFormat(locale, { numeric: 'auto' }).format(0, 'minute'), full }
  const rtf = new Intl.RelativeTimeFormat(locale, { numeric: 'always' })
  if (minutes < 60) return { short: rtf.format(-minutes, 'minute'), full }
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return { short: rtf.format(-hours, 'hour'), full }
  return { short: rtf.format(-Math.floor(hours / 24), 'day'), full }
}

// One timer for the whole page, however many labels are on screen.
const TICK_MS = 60_000
const listeners = new Set<() => void>()
let now = Date.now()
let timer: ReturnType<typeof setInterval> | undefined

function subscribe(listener: () => void) {
  listeners.add(listener)
  if (!timer) {
    now = Date.now()
    timer = setInterval(() => {
      now = Date.now()
      for (const l of listeners) l()
    }, TICK_MS)
  }
  return () => {
    listeners.delete(listener)
    if (listeners.size === 0 && timer) {
      clearInterval(timer)
      timer = undefined
    }
  }
}

/** The current time, updated once a minute, so "3 分前" does not go stale on an open page. */
export function useNow(): number {
  return useSyncExternalStore(subscribe, () => now)
}
