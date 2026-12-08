// Touch helpers for the genetic editor: how big a target must be for a finger,
// and the small rules behind the on-screen buttons that replace keys.

import type { GeShape } from '@/lib/ge-profile'
import { removeVertex } from '@/lib/ge-shape'

/** Tailwind classes that make a control at least 44 px (Apple HIG) when the main input is touch. Desktop is unchanged. */
export const TOUCH_TARGET = '[@media(pointer:coarse)]:min-h-11 [@media(pointer:coarse)]:min-w-11'

/** Screen pixels within which a press grabs a handle, closes a polygon or hits a line. */
export const GRAB_PX = 8
export const HIT_PX = 6
/** A finger is far less precise than a mouse or a pen tip. */
export const GRAB_PX_TOUCH = 22
export const HIT_PX_TOUCH = 16

/** The grab and hit radii (screen pixels) for a pointer; only a finger gets the large ones. */
export function pointerRadii(pointerType: string | undefined): { grab: number; hit: number } {
  return pointerType === 'touch' ? { grab: GRAB_PX_TOUCH, hit: HIT_PX_TOUCH } : { grab: GRAB_PX, hit: HIT_PX }
}

/** How many distinct points a polygon or line being placed needs before it can be finished. */
export function pointsNeeded(kind: 'polygon' | 'polyline'): number {
  return kind === 'polygon' ? 3 : 2
}

/** True when the points placed so far are enough for the "finish" button. */
export function canFinishPoints(kind: 'polygon' | 'polyline', points: readonly (readonly [number, number])[]): boolean {
  return new Set(points.map(([x, y]) => `${x},${y}`)).size >= pointsNeeded(kind)
}

/** Take back the last placed point; the last remaining point takes the whole shape back (null). */
export function withoutLastPoint<T extends { points: unknown[] }>(pending: T): T | null {
  return pending.points.length > 1 ? { ...pending, points: pending.points.slice(0, -1) } : null
}

/** True when the vertex can be removed (the shape keeps enough points). */
export function canRemoveVertex(shape: GeShape, index: number): boolean {
  return removeVertex(shape, index) !== shape
}
