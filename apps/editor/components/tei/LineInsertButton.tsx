'use client'

import { Plus } from 'lucide-react'
import { useTranslations } from 'next-intl'

interface LineInsertButtonProps {
  onClick: () => void
  position: 'before' | 'after'
}

export function LineInsertButton({ onClick, position }: LineInsertButtonProps) {
  const t = useTranslations('Editor')
  return (
    <div className={`relative ${position === 'before' ? '-mt-2 mb-2' : 'mt-2 -mb-2'}`}>
      {/* Faintly visible by default so it is discoverable on touch devices,
          which have no hover state. */}
      <div className="flex items-center gap-2 opacity-30 hover:opacity-100 transition-opacity duration-200">
        <div className="flex-1 h-px bg-[var(--ds-surface-2)] dark:bg-[var(--ds-surface-2)]"></div>
        <button
          onClick={(e) => {
            e.stopPropagation()
            onClick()
          }}
          className="group px-2 py-1 text-xs bg-[var(--ds-surface-2)] hover:bg-[var(--ds-surface-2)] dark:hover:bg-[var(--ds-surface-2)] rounded-full border border-[var(--ds-border)] hover:border-[var(--ds-primary)] dark:hover:border-[var(--ds-primary)] transition-all duration-200 flex items-center gap-1 cursor-pointer"
          title={t('insertLine')}
        >
          <Plus className="w-3 h-3 text-[var(--ds-fg-muted)] group-hover:text-[var(--ds-primary)] dark:group-hover:text-[var(--ds-primary)]" />
          <span className="text-[var(--ds-fg-muted)] group-hover:text-[var(--ds-primary)] dark:group-hover:text-[var(--ds-primary)]">
            {t('insertLine')}
          </span>
        </button>
        <div className="flex-1 h-px bg-[var(--ds-surface-2)] dark:bg-[var(--ds-surface-2)]"></div>
      </div>
    </div>
  )
}
