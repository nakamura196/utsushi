import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'

/** For the `<thead>` in a StickyHeadTable. */
export const STICKY_HEAD = 'bg-[var(--ds-surface)] group-data-[fits=true]/table:sticky top-0 z-10 shadow-[0_1px_0_var(--ds-border)]'

/**
 * The frame of a long table. The page scrolls, and the heading row stays at the top of the window.
 * A table wider than its frame scrolls sideways instead; a box that scrolls cannot let its heading stay in the window.
 */
export function StickyHeadTable({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  const [fits, setFits] = useState(false)
  useLayoutEffect(() => {
    const frame = ref.current
    const table = frame?.querySelector('table')
    if (!frame || !table) return
    const measure = () => setFits(table.offsetWidth <= frame.clientWidth)
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(measure)
    observer.observe(frame)
    observer.observe(table)
    return () => observer.disconnect()
  }, [])
  return (
    <div
      ref={ref}
      data-fits={fits}
      className={`group/table rounded-lg border border-[var(--ds-border)] ${fits ? '[&_th:first-child]:rounded-tl-lg [&_th:last-child]:rounded-tr-lg' : 'overflow-x-auto'}`}
    >
      {children}
    </div>
  )
}
