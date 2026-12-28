import { useRef, type RefObject } from 'react'
import { useTranslations } from 'use-intl'
import { MoveHorizontal } from 'lucide-react'
import { clampTextWidth, DEFAULT_TEXT_WIDTH, MAX_TEXT_WIDTH, MIN_TEXT_WIDTH } from '@/lib/use-editor-view'

interface PaneSplitterProps {
  /** The box that holds both panes. */
  containerRef: RefObject<HTMLDivElement | null>
  /** Width of the left pane, in percent. */
  value: number
  onChange: (percent: number) => void
  className?: string
}

/** The border between the text and the image: drag it, or double-click for the usual widths. */
export function PaneSplitter({ containerRef, value, onChange, className = '' }: PaneSplitterProps) {
  const t = useTranslations('Editor')
  const dragging = useRef(false)
  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label={t('splitter')}
      aria-valuenow={Math.round(value)}
      aria-valuemin={MIN_TEXT_WIDTH}
      aria-valuemax={MAX_TEXT_WIDTH}
      title={t('splitterHint')}
      tabIndex={0}
      data-testid="pane-splitter"
      onPointerDown={(e) => {
        e.preventDefault()
        dragging.current = true
        e.currentTarget.setPointerCapture(e.pointerId)
      }}
      onPointerMove={(e) => {
        const box = containerRef.current?.getBoundingClientRect()
        if (!dragging.current || !box?.width) return
        onChange(clampTextWidth(((e.clientX - box.left) / box.width) * 100))
      }}
      onPointerUp={() => (dragging.current = false)}
      onPointerCancel={() => (dragging.current = false)}
      onDoubleClick={() => onChange(DEFAULT_TEXT_WIDTH)}
      onKeyDown={(e) => {
        const step = e.key === 'ArrowLeft' ? -2 : e.key === 'ArrowRight' ? 2 : 0
        if (!step) return
        e.preventDefault()
        onChange(clampTextWidth(value + step))
      }}
      className={`relative flex-none w-2 items-center justify-center cursor-col-resize touch-none bg-[var(--ds-border)] hover:bg-[var(--ds-primary)] focus-visible:bg-[var(--ds-primary)] outline-none ${className}`}
    >
      <span className="absolute z-10 rounded-full border border-[var(--ds-border)] bg-[var(--ds-bg)] p-0.5 text-[var(--ds-fg-muted)] shadow-sm pointer-events-none">
        <MoveHorizontal aria-hidden className="w-3.5 h-3.5" />
      </span>
    </div>
  )
}
