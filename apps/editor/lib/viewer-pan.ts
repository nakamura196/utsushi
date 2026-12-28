export interface Box {
  x: number
  y: number
  width: number
  height: number
}

/** How far to move along one axis so that [start, start+size] is inside the view. */
function shift(start: number, size: number, viewStart: number, viewSize: number): number {
  if (start >= viewStart && start + size <= viewStart + viewSize) return 0
  // Too long to fit: show its beginning, where reading starts.
  if (size > viewSize * 0.9) return start - viewSize * 0.05 - viewStart
  // The middle, not the nearest edge: the small overview covers a corner of the view.
  return start + size / 2 - (viewStart + viewSize / 2)
}

/** The move of the view that shows the whole target, or null when it is already in view. */
export function panIntoView(target: Box, view: Box): { x: number; y: number } | null {
  const x = shift(target.x, target.width, view.x, view.width)
  const y = shift(target.y, target.height, view.y, view.height)
  return x === 0 && y === 0 ? null : { x, y }
}
