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
}

/** The icon rail at the left edge, as in Mirador and Kasane: each icon puts another
 *  panel beside the page image, which stays in view. */
export function EditorRail<Id extends string>({ label, items, active, onSelect }: EditorRailProps<Id>) {
  return (
    <nav
      aria-label={label}
      className="flex flex-col flex-none w-16 py-1 gap-0.5 border-r border-[var(--ds-border)] bg-[var(--ds-surface)] select-none"
    >
      {items.map(({ id, label, icon: Icon, badge }) => (
        <button
          key={id}
          type="button"
          aria-pressed={active === id}
          data-testid={`left-tab-${id}`}
          onClick={() => onSelect(id)}
          className={`w-full px-1 py-2 flex flex-col items-center gap-1 border-l-2 transition-colors cursor-pointer ${
            active === id
              ? 'border-[var(--ds-primary)] bg-[var(--ds-bg)] text-[var(--ds-primary)]'
              : 'border-transparent text-[var(--ds-fg-muted)] hover:text-[var(--ds-fg)] hover:bg-[var(--ds-surface-2)]'
          }`}
        >
          <Icon aria-hidden className="w-5 h-5" />
          <span className="text-[11px] leading-tight font-medium text-center">{label}</span>
          {badge && <span className="text-[11px] leading-tight text-center">{badge}</span>}
        </button>
      ))}
    </nav>
  )
}
