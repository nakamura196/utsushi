import { useRef, type RefObject } from 'react'
import { useTranslations } from 'use-intl'
import { MoveHorizontal, MoveVertical } from 'lucide-react'
import { clampTextShare, DEFAULT_TEXT_HEIGHT, DEFAULT_TEXT_WIDTH, MAX_TEXT_SHARE, MIN_TEXT_SHARE } from '@/lib/use-editor-view'

interface PaneSplitterProps {
  /** The box that holds both panes. */
  containerRef: RefObject<HTMLDivElement | null>
  /** `columns`: the text is left of the image; `rows`: the text is below it. */
  direction?: 'columns' | 'rows'
  /** Share of the text pane, in percent: its width in `columns`, its height in `rows`. */
  value: number
  onChange: (percent: number) => void
  className?: string
}

/** The border between the text and the image: drag it, or double-click for the usual sizes. */
export function PaneSplitter({ containerRef, direction = 'columns', value, onChange, className = '' }: PaneSplitterProps) {
  const t = useTranslations('Editor')
  const dragging = useRef(false)
  const rows = direction === 'rows'
  const Grip = rows ? MoveVertical : MoveHorizontal
  return (
    <div
      role="separator"
      aria-orientation={rows ? 'horizontal' : 'vertical'}
      aria-label={t('splitter')}
      aria-valuenow={Math.round(value)}
      aria-valuemin={MIN_TEXT_SHARE}
      aria-valuemax={MAX_TEXT_SHARE}
      title={t(rows ? 'splitterRowsHint' : 'splitterHint')}
      tabIndex={0}
      data-testid={rows ? 'pane-splitter-rows' : 'pane-splitter'}
      onPointerDown={(e) => {
        e.preventDefault()
        dragging.current = true
        e.currentTarget.setPointerCapture(e.pointerId)
      }}
      onPointerMove={(e) => {
        const box = containerRef.current?.getBoundingClientRect()
        if (!dragging.current || !box?.width || !box.height) return
        // Below the image, the text grows as the border goes up.
        const share = rows ? (box.bottom - e.clientY) / box.height : (e.clientX - box.left) / box.width
        onChange(clampTextShare(share * 100))
      }}
      onPointerUp={() => (dragging.current = false)}
      onPointerCancel={() => (dragging.current = false)}
      onDoubleClick={() => onChange(rows ? DEFAULT_TEXT_HEIGHT : DEFAULT_TEXT_WIDTH)}
      onKeyDown={(e) => {
        const [less, more] = rows ? ['ArrowDown', 'ArrowUp'] : ['ArrowLeft', 'ArrowRight']
        const step = e.key === less ? -2 : e.key === more ? 2 : 0
        if (!step) return
        e.preventDefault()
        onChange(clampTextShare(value + step))
      }}
      className={`relative flex-none ${rows ? 'h-2 w-full cursor-row-resize' : 'w-2 cursor-col-resize'} items-center justify-center touch-none bg-[var(--ds-border)] hover:bg-[var(--ds-primary)] focus-visible:bg-[var(--ds-primary)] outline-none ${className}`}
    >
      <span className="absolute z-10 rounded-full border border-[var(--ds-border)] bg-[var(--ds-bg)] p-0.5 text-[var(--ds-fg-muted)] shadow-sm pointer-events-none">
        <Grip aria-hidden className="w-3.5 h-3.5" />
      </span>
    </div>
  )
}
