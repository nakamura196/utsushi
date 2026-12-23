// The readings of a book-wide OCR run, kept in this browser until they are used: a run takes
// hours on some computers, and closing the tab or a crash used to throw all of it away.
//
// One localStorage entry per book. A reading belongs to a page as it was when it was read, so
// each is stored with a fingerprint of that page and is given back only to a page that still has
// the same text and regions. A page replaced and saved since then gets nothing back.
// Every storage access is wrapped: the editor must work where localStorage throws or is full.

import type { TEIPage } from '@tei-iiif-editor/shared-types'
import { hashText } from '@/lib/save-draft'
import type { PageNote } from './batch'
import type { OcrDetection } from './types'

export const KEPT_READINGS_PREFIX = 'utsushi-book-ocr:'
/** Books kept, the present one included. Drafts and bookmarks share the same few MB. */
export const MAX_KEPT_BOOKS = 3

export interface KeptReading {
  /** Page number, from 1. */
  page: number
  engineId: string
  detections: OcrDetection[]
  notes: PageNote[]
}

interface Entry {
  at: number
  readings: (KeptReading & { was: string })[]
}

type StorageLike = Pick<Storage, 'getItem' | 'setItem' | 'removeItem' | 'key' | 'length'>

function defaultStorage(): StorageLike | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null
  } catch {
    return null
  }
}

/** Without the ids: some are made anew each time a file is opened. */
const fingerprint = (page: TEIPage) =>
  hashText(
    JSON.stringify([
      page.graphic?.url,
      page.lines.map((l) => [l.type, l.text]),
      page.zones.map((z) => [z.ulx, z.uly, z.lrx, z.lry]),
    ]),
  )

function parseEntry(text: string | null): Entry | null {
  if (!text) return null
  try {
    const e = JSON.parse(text) as Entry | null
    if (!e || typeof e.at !== 'number' || !Array.isArray(e.readings)) return null
    const ok = e.readings.every(
      (r) =>
        r &&
        Number.isInteger(r.page) &&
        typeof r.engineId === 'string' &&
        typeof r.was === 'string' &&
        Array.isArray(r.notes) &&
        Array.isArray(r.detections) &&
        r.detections.every((d) => typeof d?.text === 'string'),
    )
    return ok ? e : null
  } catch {
    return null
  }
}

/** The other books' entries, oldest first. */
function otherBooks(storage: StorageLike, own: string): string[] {
  const at = new Map<string, number>()
  for (let i = 0; i < storage.length; i++) {
    const key = storage.key(i)
    if (key?.startsWith(KEPT_READINGS_PREFIX) && key !== own) at.set(key, parseEntry(storage.getItem(key))?.at ?? 0)
  }
  return [...at].sort((a, b) => a[1] - b[1]).map(([key]) => key)
}

function trySet(storage: StorageLike, key: string, text: string): boolean {
  try {
    storage.setItem(key, text)
    return true
  } catch {
    return false // full
  }
}

/** Keep the readings of a book in place of those kept before. False when they could not be kept. */
export function keepReadings(
  book: string,
  readings: (KeptReading & { source: TEIPage })[],
  storage: StorageLike | null = defaultStorage(),
  now: number = Date.now(),
): boolean {
  if (!storage) return false
  try {
    const key = KEPT_READINGS_PREFIX + book
    const entry: Entry = {
      at: now,
      readings: readings.map(({ page, engineId, detections, notes, source }) => ({
        page,
        engineId,
        detections,
        notes,
        was: fingerprint(source),
      })),
    }
    const text = JSON.stringify(entry)
    const others = otherBooks(storage, key)
    for (const old of others.splice(0, Math.max(0, others.length - MAX_KEPT_BOOKS + 1))) storage.removeItem(old)
    if (trySet(storage, key, text)) return true
    // Full: the other books make room, the oldest first.
    for (const old of others) {
      storage.removeItem(old)
      if (trySet(storage, key, text)) return true
    }
    return false
  } catch {
    return false
  }
}

/** The kept readings whose pages are still as they were. */
export function keptReadings(
  book: string,
  pages: TEIPage[],
  storage: StorageLike | null = defaultStorage(),
): KeptReading[] {
  try {
    const entry = parseEntry(storage?.getItem(KEPT_READINGS_PREFIX + book) ?? null)
    return (entry?.readings ?? []).flatMap(({ was, ...r }) => {
      const page = pages[r.page - 1]
      return page && fingerprint(page) === was ? [r] : []
    })
  } catch {
    return []
  }
}

export function dropReadings(book: string, storage: StorageLike | null = defaultStorage()): void {
  try {
    storage?.removeItem(KEPT_READINGS_PREFIX + book)
  } catch {
    // Nothing was kept, then.
  }
}
