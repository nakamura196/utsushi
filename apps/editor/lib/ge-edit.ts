// Edits to a genetic page (docs/plans/editor-modes.md): the text, tags, notes and
// order of signs (Stage 3b); adding, reshaping and deleting signs (Stage 3c); layers (Stage 3d).
// Every function returns a new page and leaves the
// given one as it was, so the editor can compare the draft with what was saved.

import { isStatusId } from '@/lib/workflow-statuses'
import { serializeGePage, type GeLayer, type GePage, type GePageStatus, type GeShape, type GeSign } from '@/lib/ge-profile'
import { removeSignFromAllLines } from '@/lib/ge-lines'

export type SignPatch = Partial<Pick<GeSign, 'text' | 'tags' | 'notes' | 'isLabel'>>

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

/** Change the text, tags, notes or label flag of one sign. Turning a sign into a label removes it from any line. */
export function updateSign(page: GePage, id: string, patch: SignPatch): GePage {
  const next = mapSigns(page, (signs) => {
    const i = signs.findIndex((s) => s.id === id)
    if (i < 0) return null
    const updated: GeSign = { ...signs[i], ...patch }
    if (!updated.isLabel) delete updated.isLabel
    const copy = signs.slice()
    copy[i] = updated
    return copy
  })
  if (next === page) return page
  return patch.isLabel ? removeSignFromAllLines(next, id) : next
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

/** Every xml:id a sign, layer or line uses on the page. */
export function idsOnPage(page: GePage): Set<string> {
  const ids = new Set<string>()
  for (const l of page.layers) {
    ids.add(l.id)
    for (const s of l.signs) ids.add(s.id)
  }
  for (const ln of page.lines ?? []) ids.add(ln.id)
  return ids
}

/**
 * Add a sign with the given shape to a layer. When `afterSignId` is given and
 * belongs to that layer, the new sign is inserted immediately after it;
 * otherwise it is appended at the end of the layer's reading order.
 * `id` should come from `newSignId(idsOnPage(page))`. Polylines and freehand
 * lines default to `isLabel: true` (profile v2 sign-kind rule).
 * The page is unchanged when the layer does not exist or the id is taken.
 */
export function addSign(page: GePage, layerId: string, shape: GeShape, id: string, afterSignId?: string | null): GePage {
  if (!page.layers.some((l) => l.id === layerId) || idsOnPage(page).has(id)) return page
  const isLabel = shape.kind === 'polyline' || shape.kind === 'freehand'
  const sign: GeSign = { id, shape, text: '', ...(isLabel ? { isLabel: true } : {}), tags: [], notes: [] }
  return {
    ...page,
    layers: page.layers.map((l) => {
      if (l.id !== layerId) return l
      const idx = afterSignId ? l.signs.findIndex((s) => s.id === afterSignId) : -1
      if (idx < 0) return { ...l, signs: [...l.signs, sign] }
      const next = l.signs.slice()
      next.splice(idx + 1, 0, sign)
      return { ...l, signs: next }
    }),
  }
}

/** Remove a sign, with its notes and any reference to it in page lines. */
export function deleteSign(page: GePage, id: string): GePage {
  const next = mapSigns(page, (signs) => {
    const i = signs.findIndex((s) => s.id === id)
    if (i < 0) return null
    return signs.filter((s) => s.id !== id)
  })
  if (next === page) return page
  return removeSignFromAllLines(next, id)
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
 * Move a single sign to 0-based `targetIndex` within its layer (clamped to valid bounds).
 */
export function moveSignToIndex(page: GePage, id: string, targetIndex: number): GePage {
  if (!Number.isFinite(targetIndex)) return page
  return mapSigns(page, (signs) => {
    const from = signs.findIndex((s) => s.id === id)
    if (from < 0) return null
    const to = Math.max(0, Math.min(signs.length - 1, Math.trunc(targetIndex)))
    if (from === to) return null
    const next = signs.slice()
    const [item] = next.splice(from, 1)
    next.splice(to, 0, item)
    return next
  })
}

/**
 * Move multiple selected signs within `layerId` to 0-based `targetIndex` (in the
 * post-removal list, clamped to `[0, remaining.length]`), preserving their
 * relative order. Matches ge_editor's "move to selected index inside layer".
 */
export function moveSignsToIndex(page: GePage, layerId: string, signIds: ReadonlySet<string>, targetIndex: number): GePage {
  if (signIds.size === 0 || !Number.isFinite(targetIndex)) return page
  const layer = page.layers.find((l) => l.id === layerId)
  if (!layer) return page
  const moving = layer.signs.filter((s) => signIds.has(s.id))
  if (moving.length === 0) return page
  const remaining = layer.signs.filter((s) => !signIds.has(s.id))
  const to = Math.max(0, Math.min(remaining.length, Math.trunc(targetIndex)))
  const next = remaining.slice()
  next.splice(to, 0, ...moving)
  if (next.every((s, i) => s === layer.signs[i])) return page
  return {
    ...page,
    layers: page.layers.map((l) => (l.id === layerId ? { ...l, signs: next } : l)),
  }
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

// ---------------------------------------------------------------- layers (Stage 3d)
//
// The order of layers is also the order of writing stages: the writer lists one
// listChange/change per layer, in layer order, so reordering layers reorders the
// stages and renaming a layer renames its stage.

export type LayerPatch = Partial<Pick<GeLayer, 'name' | 'color' | 'unlisted'>>

/** Colours offered for new layers, in order; the first one no layer uses is taken. */
export const LAYER_COLORS = ['#e6194b', '#3cb44b', '#4363d8', '#f58231', '#911eb4', '#42d4f4', '#f032e6', '#9a6324']

export function nextLayerColor(page: GePage): string {
  const used = new Set(page.layers.map((l) => (l.color ?? '').toLowerCase()))
  return LAYER_COLORS.find((c) => !used.has(c)) ?? LAYER_COLORS[page.layers.length % LAYER_COLORS.length]
}

/**
 * A new layer id: `L_` + a UUID, as ge_editor names layers (`L_` + its layer id,
 * which is a UUID v4). `random` is for tests.
 */
export function newLayerId(taken: Set<string>, random: () => string = () => crypto.randomUUID()): string {
  let id = `L_${random()}`
  // A UUID clash is practically impossible; a few tries are plenty.
  for (let i = 0; i < 10 && taken.has(id); i++) id = `L_${random()}`
  if (taken.has(id)) throw new Error('could not make a new layer id')
  return id
}

/** Add an empty layer at the end (the last writing stage). Unchanged if the id is taken. */
export function addLayer(page: GePage, id: string, name: string, color?: string): GePage {
  if (idsOnPage(page).has(id)) return page
  const layer: GeLayer = { id, name: name.trim(), color: color?.trim() || undefined, unlisted: false, signs: [] }
  return { ...page, layers: [...page.layers, layer] }
}

/**
 * Rename, recolour, or put a layer into / out of the layer list. A name or
 * colour is trimmed; an empty colour removes it (the layer is drawn grey).
 */
export function updateLayer(page: GePage, id: string, patch: LayerPatch): GePage {
  const i = page.layers.findIndex((l) => l.id === id)
  if (i < 0) return page
  const next: GeLayer = { ...page.layers[i] }
  if (patch.name !== undefined) next.name = patch.name.trim()
  if ('color' in patch) next.color = patch.color?.trim() || undefined
  if (patch.unlisted !== undefined) next.unlisted = patch.unlisted
  const layers = page.layers.slice()
  layers[i] = next
  return { ...page, layers }
}

/** Move a layer one place up (-1, an earlier stage) or down (+1). Unchanged at either end. */
export function moveLayer(page: GePage, id: string, delta: -1 | 1): GePage {
  const i = page.layers.findIndex((l) => l.id === id)
  const j = i + delta
  if (i < 0 || j < 0 || j >= page.layers.length) return page
  const layers = page.layers.slice()
  ;[layers[i], layers[j]] = [layers[j], layers[i]]
  return { ...page, layers }
}

/**
 * Why a layer cannot be deleted, or null if it can. A layer with signs is kept
 * (as in ge_editor: move or delete the signs first), and so is a layer that a
 * sign elsewhere names in `@corresp`, so no reference is left pointing nowhere.
 */
export function layerDeleteBlock(page: GePage, id: string): 'signs' | 'referenced' | null {
  const layer = page.layers.find((l) => l.id === id)
  if (!layer) return null
  if (layer.signs.length > 0) return 'signs'
  if (page.layers.some((l) => l.signs.some((s) => s.corresp === id))) return 'referenced'
  return null
}

/** Delete an empty layer. Unchanged when `layerDeleteBlock` gives a reason. */
export function deleteLayer(page: GePage, id: string): GePage {
  if (!page.layers.some((l) => l.id === id) || layerDeleteBlock(page, id)) return page
  return { ...page, layers: page.layers.filter((l) => l.id !== id) }
}

/**
 * Move a sign to the end of another layer (the end of its reading order). If the
 * sign named that layer in `@corresp`, the disagreement is resolved and
 * `@corresp` is dropped; a `@corresp` naming some other layer is kept.
 */
export function moveSignToLayer(page: GePage, signId: string, layerId: string): GePage {
  const from = page.layers.find((l) => l.signs.some((s) => s.id === signId))
  if (!from || from.id === layerId || !page.layers.some((l) => l.id === layerId)) return page
  const sign = from.signs.find((s) => s.id === signId)!
  const moved: GeSign = { ...sign }
  if (moved.corresp === layerId) delete moved.corresp
  return {
    ...page,
    layers: page.layers.map((l) =>
      l.id === from.id
        ? { ...l, signs: l.signs.filter((s) => s.id !== signId) }
        : l.id === layerId
          ? { ...l, signs: [...l.signs, moved] }
          : l,
    ),
  }
}

/** Move multiple signs to the end of `layerId`, keeping their current order. */
export function moveSignsToLayer(page: GePage, signIds: ReadonlySet<string>, layerId: string): GePage {
  if (signIds.size === 0 || !page.layers.some((l) => l.id === layerId)) return page
  const moved: GeSign[] = []
  let changed = false
  const stripped = page.layers.map((l) => {
    if (l.id === layerId) return l
    const keep: GeSign[] = []
    for (const s of l.signs) {
      if (signIds.has(s.id)) {
        const copy: GeSign = { ...s }
        if (copy.corresp === layerId) delete copy.corresp
        moved.push(copy)
        changed = true
      } else {
        keep.push(s)
      }
    }
    return keep.length === l.signs.length ? l : { ...l, signs: keep }
  })
  if (!changed) return page
  return {
    ...page,
    layers: stripped.map((l) => (l.id === layerId ? { ...l, signs: [...l.signs, ...moved] } : l)),
  }
}

/** Add tags to multiple signs at once, avoiding duplicates. */
export function addTagsToSigns(page: GePage, signIds: ReadonlySet<string>, tags: string[]): GePage {
  const clean = [...new Set(tags.map((t) => t.trim()).filter(Boolean))]
  if (signIds.size === 0 || clean.length === 0) return page
  return mapSigns(page, (signs) => {
    let touched = false
    const next = signs.map((s) => {
      if (!signIds.has(s.id)) return s
      const merged = [...new Set([...s.tags, ...clean])]
      if (merged.length === s.tags.length) return s
      touched = true
      return { ...s, tags: merged }
    })
    return touched ? next : null
  })
}

/** Delete multiple signs at once, also removing them from any baselines. */
export function deleteSigns(page: GePage, signIds: ReadonlySet<string>): GePage {
  if (signIds.size === 0) return page
  let next = mapSigns(page, (signs) => {
    const filtered = signs.filter((s) => !signIds.has(s.id))
    return filtered.length === signs.length ? null : filtered
  })
  if (next === page) return page
  for (const id of signIds) next = removeSignFromAllLines(next, id)
  return next
}

/** Append a note (comment) to multiple signs at once. */
export function addNoteToSigns(page: GePage, signIds: ReadonlySet<string>, note: string): GePage {
  const trimmed = note.trim()
  if (signIds.size === 0 || !trimmed) return page
  return mapSigns(page, (signs) => {
    let touched = false
    const next = signs.map((s) => {
      if (!signIds.has(s.id)) return s
      touched = true
      return { ...s, notes: [...s.notes, trimmed] }
    })
    return touched ? next : null
  })
}

/** Update the page's editorial workflow status (`revisionDesc/@status`). */
export function setPageStatus(page: GePage, status: GePageStatus): GePage {
  // Any id of the configured list; only its form is checked, since it is written into the file as it is.
  if (!isStatusId(status) || page.status === status) return page
  return { ...page, status }
}
