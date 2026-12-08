// A horizontal bar between two boxes of the side panel. Dragging it changes the
// height of one box; the height is remembered in localStorage, so it stays the
// same on the next page and the next visit. A double click goes back to the
// default size (null).

import { useCallback, useRef, useState, type RefObject } from 'react'

const STORAGE_KEY = 'ge-editor.pane-heights'
const MIN_PX = 48
const KEY_STEP = 24

function readAll(): Record<string, number> {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    const parsed: unknown = raw ? JSON.parse(raw) : {}
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, number>) : {}
  } catch {
    return {}
  }
}

/** A remembered pane height in CSS pixels, or null for the default size. */
export function usePaneHeight(name: string): [number | null, (h: number | null) => void] {
  const [height, setHeight] = useState<number | null>(() => {
    const v = readAll()[name]
    return typeof v === 'number' && Number.isFinite(v) ? v : null
  })
  const set = useCallback(
    (h: number | null) => {
      setHeight(h)
      try {
        const all = readAll()
        if (h === null) delete all[name]
        else all[name] = Math.round(h)
        localStorage.setItem(STORAGE_KEY, JSON.stringify(all))
      } catch {
        // localStorage unavailable (private mode etc.) — the size still changes for this visit.
      }
    },
    [name],
  )
  return [height, set]
}

export function PaneSplitter({
  target,
  container,
  edge,
  label,
  onResize,
  testId,
}: {
  /** The box whose height changes. */
  target: RefObject<HTMLElement | null>
  /** The panel the boxes share; a box may not take all of it. */
  container: RefObject<HTMLElement | null>
  /** 'above': the box is above the bar (dragging down makes it taller). 'below': the box is under the bar. */
  edge: 'above' | 'below'
  label: string
  onResize: (h: number | null) => void
  testId?: string
}) {
  const start = useRef<{ y: number; h: number; max: number } | null>(null)
  const maxHeight = () => Math.max(MIN_PX, (container.current?.clientHeight ?? 600) - 160)
  const clamp = (h: number, max: number) => Math.max(MIN_PX, Math.min(max, h))

  return (
    <div
      role="separator"
      aria-orientation="horizontal"
      aria-label={label}
      title={label}
      tabIndex={0}
      data-testid={testId}
      className="group relative h-2 shrink-0 cursor-row-resize touch-none select-none flex items-center justify-center hover:bg-[var(--ds-surface)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--ds-primary)]"
      onPointerDown={(e) => {
        if (e.button !== 0 || !target.current) return
        e.preventDefault()
        e.currentTarget.setPointerCapture(e.pointerId)
        start.current = { y: e.clientY, h: target.current.getBoundingClientRect().height, max: maxHeight() }
      }}
      onPointerMove={(e) => {
        const s = start.current
        if (!s) return
        const dy = e.clientY - s.y
        onResize(clamp(edge === 'above' ? s.h + dy : s.h - dy, s.max))
      }}
      onPointerUp={(e) => {
        start.current = null
        if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId)
      }}
      onPointerCancel={() => {
        start.current = null
      }}
      onDoubleClick={() => onResize(null)}
      onKeyDown={(e) => {
        if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return
        if (!target.current) return
        e.preventDefault()
        e.stopPropagation()
        const h = target.current.getBoundingClientRect().height
        const down = e.key === 'ArrowDown'
        onResize(clamp(h + ((edge === 'above') === down ? KEY_STEP : -KEY_STEP), maxHeight()))
      }}
    >
      <span aria-hidden className="block w-10 h-1 rounded-full bg-[var(--ds-border)] group-hover:bg-[var(--ds-fg-muted)]" />
    </div>
  )
}
