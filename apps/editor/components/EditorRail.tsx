import type { ReactNode } from 'react'
import type { LucideIcon } from 'lucide-react'

export interface RailItem<Id extends string> {
  id: Id
  label: string
  icon: LucideIcon
  /** Short state under the label, e.g. "2 / 5" while pages are being read. */
  badge?: string | null
}

interface EditorRailProps<Id extends string> {
  label: string
  items: RailItem<Id>[]
  active: Id
  onSelect: (id: Id) => void
  /** Above the panel buttons: what has to be at hand whichever panel is open. */
  children?: ReactNode
}

/** Shared by the panel buttons and the links and actions above them. */
export const railItemClass = 'w-full px-0.5 py-2 flex flex-col items-center gap-1 transition-colors cursor-pointer'
export const railLabelClass = 'text-[11px] leading-tight font-medium text-center text-balance'

/** The icon rail at the left edge, as in Mirador and Kasane: each icon puts another
 *  panel beside the page image, which stays in view. */
export function EditorRail<Id extends string>({ label, items, active, onSelect, children }: EditorRailProps<Id>) {
  return (
    <nav
      aria-label={label}
      className="flex flex-col flex-none w-16 overflow-y-auto py-1 gap-0.5 border-r border-[var(--ds-border)] bg-[var(--ds-surface)] select-none"
    >
      {children}
      {items.map(({ id, label, icon: Icon, badge }) => (
        <button
          key={id}
          type="button"
          aria-pressed={active === id}
          data-testid={`left-tab-${id}`}
          onClick={() => onSelect(id)}
          className={`${railItemClass} border-l-2 ${
            active === id
              ? 'border-[var(--ds-primary)] bg-[var(--ds-bg)] text-[var(--ds-primary)]'
              : 'border-transparent text-[var(--ds-fg-muted)] hover:text-[var(--ds-fg)] hover:bg-[var(--ds-surface-2)]'
          }`}
        >
          <Icon aria-hidden className="w-5 h-5" />
          <span className={railLabelClass}>{label}</span>
          {badge && <span className="text-[11px] leading-tight text-center">{badge}</span>}
        </button>
      ))}
    </nav>
  )
}
