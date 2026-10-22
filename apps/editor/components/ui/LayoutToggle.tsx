'use client'

import { Columns2, Rows2, MonitorSmartphone } from 'lucide-react'
import { useTranslations } from 'next-intl'

export type Layout = 'auto' | 'side' | 'stacked'

interface LayoutToggleProps {
  value: Layout
  onChange: (next: Layout) => void
}

export function LayoutToggle({ value, onChange }: LayoutToggleProps) {
  const t = useTranslations('Editor')
  const options = [
    { id: 'auto', label: t('layoutAuto'), Icon: MonitorSmartphone },
    { id: 'side', label: t('layoutSide'), Icon: Columns2 },
    { id: 'stacked', label: t('layoutStacked'), Icon: Rows2 },
  ] as const

  return (
    <div role="group" aria-label={t('layout')} className="flex rounded border border-[var(--ds-border)] overflow-hidden">
      {options.map(({ id, label, Icon }) => (
        <button
          key={id}
          type="button"
          onClick={() => onChange(id)}
          aria-pressed={value === id}
          title={label}
          aria-label={label}
          data-testid={`layout-${id}`}
          className={`p-1.5 cursor-pointer transition-colors ${value === id ? 'bg-[var(--ds-primary)] text-white' : 'text-[var(--ds-fg-muted)] hover:text-[var(--ds-fg)]'}`}
        >
          <Icon className="w-4 h-4" />
        </button>
      ))}
    </div>
  )
}
