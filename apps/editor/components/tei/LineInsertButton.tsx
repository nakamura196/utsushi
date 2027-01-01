'use client'

import { Plus } from 'lucide-react'
import { useTranslations } from 'use-intl'
import type { LineSpacing } from '@/lib/use-text-view'

interface LineInsertButtonProps {
  onClick: () => void
  position: 'before' | 'after'
  /** Below the widest line spacing: take no room between lines; show only on hover. */
  spacing?: LineSpacing
  /** The page has no lines: nothing else is there, so it is not faint. */
  alone?: boolean
}

export function LineInsertButton({ onClick, position, spacing = 3, alone = false }: LineInsertButtonProps) {
  const compact = spacing < 3
  const t = useTranslations('Editor')
  return (
    <div className={compact ? 'relative h-0 z-10' : `relative ${position === 'before' ? '-mt-2 mb-2' : 'mt-2 -mb-2'}`}>
      {/* Faintly visible by default so it is discoverable on touch devices,
          which have no hover state. In compact mode it overlaps the line
          border as a small faint "+", so it adds no height. */}
      <div className={`flex items-center gap-2 hover:opacity-100 transition-opacity duration-200 ${compact ? 'absolute inset-x-0 -translate-y-1/2 opacity-40 pointer-events-none' : alone ? '' : 'opacity-30'}`}>
        <div className="flex-1 h-px bg-[var(--ds-surface-2)] dark:bg-[var(--ds-surface-2)]"></div>
        <button
          onClick={(e) => {
            e.stopPropagation()
            onClick()
          }}
          className={`group pointer-events-auto ${compact ? 'px-1 py-0' : 'px-2 py-1'} text-xs bg-[var(--ds-surface-2)] hover:bg-[var(--ds-surface-2)] dark:hover:bg-[var(--ds-surface-2)] rounded-full border border-[var(--ds-border)] hover:border-[var(--ds-primary)] dark:hover:border-[var(--ds-primary)] transition-all duration-200 flex items-center gap-1 cursor-pointer`}
          title={t('insertLine')}
        >
          <Plus className="w-3 h-3 text-[var(--ds-fg-muted)] group-hover:text-[var(--ds-primary)] dark:group-hover:text-[var(--ds-primary)]" />
          <span className={`${compact ? 'sr-only ' : ''}text-[var(--ds-fg-muted)] group-hover:text-[var(--ds-primary)] dark:group-hover:text-[var(--ds-primary)]`}>
            {t('insertLine')}
          </span>
        </button>
        <div className="flex-1 h-px bg-[var(--ds-surface-2)] dark:bg-[var(--ds-surface-2)]"></div>
      </div>
    </div>
  )
}
