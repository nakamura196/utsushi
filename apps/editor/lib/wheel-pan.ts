/** How far, in pixels, a turn of the wheel over the page image moves the image. Null = it zooms, as OpenSeadragon does. */
export function wheelPan(
  e: Pick<WheelEvent, 'deltaX' | 'deltaY' | 'deltaMode' | 'shiftKey' | 'ctrlKey' | 'metaKey'>,
  /** The setting: the wheel moves the image up and down instead of zooming. */
  pans: boolean,
): { x: number; y: number } | null {
  if (e.ctrlKey || e.metaKey) return null // also a pinch on a touchpad
  const unit = [1, 40, 400][e.deltaMode] ?? 1 // pixels, lines, pages
  const x = e.deltaX * unit
  const y = e.deltaY * unit
  // With Shift most browsers already report a sideways turn; the others report it as up and down.
  if (e.shiftKey) return { x: x || y, y: 0 }
  if (pans) return { x, y }
  return Math.abs(x) > Math.abs(y) ? { x, y: 0 } : null
}
