// Geometry for drawing and reshaping signs (docs/plans/editor-modes.md, Stage 3c).
// Coordinates are image pixels of the surface. Everything the editor writes is
// rounded to whole pixels and kept inside the surface, so a drawn shape never
// produces `10.5` or a negative coordinate.

import type { GeShape } from '@/lib/ge-profile'

export type Point = [number, number]

/** What a drag acts on: a corner or edge of a rectangle, a point of a polygon or line, or the whole shape. */
export type Handle =
  | { kind: 'corner'; corner: 'nw' | 'ne' | 'sw' | 'se' }
  | { kind: 'edge'; edge: 'n' | 's' | 'w' | 'e' }
  | { kind: 'vertex'; index: number }
  | { kind: 'body' }

/** Shapes the editor can draw and reshape. Freehand lines are shown only (Stage 3 design). */
export const isReshapable = (s: GeShape) => s.kind !== 'freehand'

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))

/** Round to whole pixels and keep inside 0..width, 0..height. */
export function fitShape(s: GeShape, width: number, height: number): GeShape {
  const px = (x: number) => Math.round(clamp(x, 0, width))
  const py = (y: number) => Math.round(clamp(y, 0, height))
  if (s.kind === 'rect') {
    const [ulx, lrx] = [px(s.ulx), px(s.lrx)].sort((a, b) => a - b)
    const [uly, lry] = [py(s.uly), py(s.lry)].sort((a, b) => a - b)
    return { kind: 'rect', ulx, uly, lrx, lry }
  }
  return { kind: s.kind, points: s.points.map(([x, y]) => [px(x), py(y)] as Point) }
}

/** A rectangle from two opposite corners, in any order. */
export const rectFrom = ([x1, y1]: Point, [x2, y2]: Point): GeShape => ({
  kind: 'rect',
  ulx: Math.min(x1, x2),
  uly: Math.min(y1, y2),
  lrx: Math.max(x1, x2),
  lry: Math.max(y1, y2),
})

/** Whether a finished shape is big enough to keep (a click without a drag gives nothing). */
export function isUsable(s: GeShape): boolean {
  if (s.kind === 'rect') return s.lrx - s.ulx >= 1 && s.lry - s.uly >= 1
  const distinct = new Set(s.points.map(([x, y]) => `${x},${y}`)).size
  return s.kind === 'polygon' ? distinct >= 3 : distinct >= 2
}

/** Where the handles of a shape are drawn and grabbed (image pixels). */
export function handlePoints(s: GeShape): { handle: Handle; at: Point }[] {
  if (s.kind === 'freehand') return []
  if (s.kind !== 'rect') return s.points.map((at, index) => ({ handle: { kind: 'vertex', index }, at }))
  const mx = (s.ulx + s.lrx) / 2
  const my = (s.uly + s.lry) / 2
  return [
    { handle: { kind: 'corner', corner: 'nw' }, at: [s.ulx, s.uly] },
    { handle: { kind: 'corner', corner: 'ne' }, at: [s.lrx, s.uly] },
    { handle: { kind: 'corner', corner: 'sw' }, at: [s.ulx, s.lry] },
    { handle: { kind: 'corner', corner: 'se' }, at: [s.lrx, s.lry] },
    { handle: { kind: 'edge', edge: 'n' }, at: [mx, s.uly] },
    { handle: { kind: 'edge', edge: 's' }, at: [mx, s.lry] },
    { handle: { kind: 'edge', edge: 'w' }, at: [s.ulx, my] },
    { handle: { kind: 'edge', edge: 'e' }, at: [s.lrx, my] },
  ]
}

/** The handle within `tolerance` pixels of a point, nearest first; vertices and corners before edges. */
export function handleAt(s: GeShape, x: number, y: number, tolerance: number): Handle | null {
  let best: Handle | null = null
  let bestD = Infinity
  for (const { handle, at } of handlePoints(s)) {
    const d = Math.hypot(at[0] - x, at[1] - y) + (handle.kind === 'edge' ? 0.01 : 0)
    if (d <= tolerance && d < bestD) {
      best = handle
      bestD = d
    }
  }
  return best
}

/**
 * The shape as it was when the drag began, with the handle moved by (dx, dy).
 * A rectangle dragged past its opposite side flips instead of turning inside out.
 */
export function dragHandle(s: GeShape, h: Handle, dx: number, dy: number): GeShape {
  if (h.kind === 'body') {
    if (s.kind === 'rect') return { kind: 'rect', ulx: s.ulx + dx, uly: s.uly + dy, lrx: s.lrx + dx, lry: s.lry + dy }
    return { kind: s.kind, points: s.points.map(([x, y]) => [x + dx, y + dy] as Point) }
  }
  if (h.kind === 'vertex') {
    if (s.kind === 'rect') return s
    return { kind: s.kind, points: s.points.map(([x, y], i) => (i === h.index ? [x + dx, y + dy] : [x, y]) as Point) }
  }
  if (s.kind !== 'rect') return s
  let { ulx, uly, lrx, lry } = s
  const side = h.kind === 'corner' ? h.corner : h.edge
  if (side.includes('n')) uly += dy
  if (side.includes('s')) lry += dy
  if (side.includes('w')) ulx += dx
  if (side.includes('e')) lrx += dx
  return rectFrom([ulx, uly], [lrx, lry])
}

/** A shape moved so that it lies inside the surface, keeping its size where it fits. */
export function keepInside(s: GeShape, width: number, height: number): GeShape {
  const xs = s.kind === 'rect' ? [s.ulx, s.lrx] : s.points.map((p) => p[0])
  const ys = s.kind === 'rect' ? [s.uly, s.lry] : s.points.map((p) => p[1])
  const shift = (lo: number, hi: number, max: number) => (lo < 0 ? -lo : hi > max ? Math.max(max - hi, -lo) : 0)
  const dx = shift(Math.min(...xs), Math.max(...xs), width)
  const dy = shift(Math.min(...ys), Math.max(...ys), height)
  return dx || dy ? dragHandle(s, { kind: 'body' }, dx, dy) : s
}

/** Remove one point of a polygon or line, keeping at least 3 (polygon) or 2 (line). */
export function removeVertex(s: GeShape, index: number): GeShape {
  if (s.kind === 'rect' || s.kind === 'freehand') return s
  const min = s.kind === 'polygon' ? 3 : 2
  if (s.points.length <= min) return s
  return { kind: s.kind, points: s.points.filter((_, i) => i !== index) }
}

/**
 * A new xml:id for a sign: `z_` and 8 random letters/digits, not used anywhere
 * on the page yet. GE Editor's own ids are `z_` + its annotation id, so a short
 * random one fits the same pattern.
 */
export function newSignId(taken: ReadonlySet<string>, random: () => number = Math.random): string {
  const abc = 'abcdefghijklmnopqrstuvwxyz0123456789'
  for (;;) {
    let id = 'z_'
    for (let i = 0; i < 8; i++) id += abc[Math.floor(random() * abc.length)]
    if (!taken.has(id)) return id
  }
}
