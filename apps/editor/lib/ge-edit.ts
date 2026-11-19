// Edits to a genetic page (docs/plans/editor-modes.md): the text, tags, notes and
// order of signs (Stage 3b); adding, reshaping and deleting signs (Stage 3c). Every function returns a new page and leaves the
// given one as it was, so the editor can compare the draft with what was saved.

import { serializeGePage, type GePage, type GeShape, type GeSign } from '@/lib/ge-profile'

export type SignPatch = Partial<Pick<GeSign, 'text' | 'tags' | 'notes'>>

function mapSigns(page: GePage, fn: (signs: GeSign[]) => GeSign[] | null): GePage {
  let changed = false
  const layers = page.layers.map((layer) => {
    const signs = fn(layer.signs)
    if (!signs) return layer
    changed = true
    return { ...layer, signs }
  })
  return changed ? { ...page, layers } : page
}

/** Change the text, tags or notes of one sign. */
export function updateSign(page: GePage, id: string, patch: SignPatch): GePage {
  return mapSigns(page, (signs) => {
    const i = signs.findIndex((s) => s.id === id)
    if (i < 0) return null
    const next = signs.slice()
    next[i] = { ...signs[i], ...patch }
    return next
  })
}

/** Replace the shape of one sign. */
export function setShape(page: GePage, id: string, shape: GeShape): GePage {
  return mapSigns(page, (signs) => {
    const i = signs.findIndex((s) => s.id === id)
    if (i < 0) return null
    const next = signs.slice()
    next[i] = { ...signs[i], shape }
    return next
  })
}

/** Every xml:id a sign or layer uses on the page. */
export function idsOnPage(page: GePage): Set<string> {
  const ids = new Set<string>()
  for (const l of page.layers) {
    ids.add(l.id)
    for (const s of l.signs) ids.add(s.id)
  }
  return ids
}

/**
 * Add a sign with the given shape at the end of a layer (the end of its reading
 * order). `id` should come from `newSignId(idsOnPage(page))`. The page is
 * unchanged when the layer does not exist or the id is taken.
 */
export function addSign(page: GePage, layerId: string, shape: GeShape, id: string): GePage {
  if (!page.layers.some((l) => l.id === layerId) || idsOnPage(page).has(id)) return page
  const sign: GeSign = { id, shape, text: '', tags: [], notes: [] }
  return { ...page, layers: page.layers.map((l) => (l.id === layerId ? { ...l, signs: [...l.signs, sign] } : l)) }
}

/** Remove a sign, with its notes. */
export function deleteSign(page: GePage, id: string): GePage {
  return mapSigns(page, (signs) => {
    const i = signs.findIndex((s) => s.id === id)
    if (i < 0) return null
    return signs.filter((s) => s.id !== id)
  })
}

/**
 * Move a sign up (-1) or down (+1) within its layer. The order of signs in a
 * layer is the reading order, so this is how a wrong order is put right.
 * Returns the page unchanged at either end.
 */
export function moveSign(page: GePage, id: string, delta: -1 | 1): GePage {
  return mapSigns(page, (signs) => {
    const i = signs.findIndex((s) => s.id === id)
    const j = i + delta
    if (i < 0 || j < 0 || j >= signs.length) return null
    const next = signs.slice()
    ;[next[i], next[j]] = [next[j], next[i]]
    return next
  })
}

/**
 * Tags as typed: separated by spaces. `@ana` is a list of tokens, so a tag can
 * never contain a space; duplicates are dropped, keeping the first.
 */
export function parseTags(input: string): string[] {
  return [...new Set(input.split(/\s+/).filter(Boolean))]
}

/** Whether the draft would write a different file from the saved page. */
export function hasChanges(saved: GePage, draft: GePage): boolean {
  return saved !== draft && serializeGePage(saved) !== serializeGePage(draft)
}

/** The time written to revisionDesc/change[@type="modified"], in the same form as Stage 2 (no milliseconds). */
export const revisionTime = (now: Date) => now.toISOString().replace(/\.\d{3}Z$/, 'Z')
