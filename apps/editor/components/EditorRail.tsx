import type { ComponentType, ReactNode } from 'react'

export interface RailItem<Id extends string> {
  id: Id
  label: string
  icon: ComponentType<{ className?: string; 'aria-hidden'?: boolean }>
  /** Short state under the label, e.g. "2 / 5" while pages are being read. */
  badge?: string | null
}

interface EditorRailProps<Id extends string> {
  label: string
  items: RailItem<Id>[]
  active: Id
  onSelect: (id: Id) => void
  /** Icons only; the names are then in the tooltips. */
  labelsHidden?: boolean
  /** Out of the way until the pointer or the keyboard reaches the left edge. */
  hidden?: boolean
  /** Above the panel buttons: what has to be at hand whichever panel is open. */
  children?: ReactNode
}

/** Shared by the panel buttons and the links and actions above them. Without the names a button keeps the height it has
 *  with them, so that no button moves when they are switched off. */
export const railItemClass =
  'relative flex-none w-full px-0.5 py-2 flex flex-col items-center gap-1 transition-colors cursor-pointer group-data-[labels=off]/rail:overflow-hidden group-data-[labels=off]/rail:before:block group-data-[labels=off]/rail:before:flex-none group-data-[labels=off]/rail:before:h-[var(--rail-icon,1.25rem)]'
/** The icon; without the names it is in the middle of the button. */
export const railIconClass = 'flex-none group-data-[labels=off]/rail:absolute group-data-[labels=off]/rail:inset-0 group-data-[labels=off]/rail:m-auto'
const railTextClass = 'leading-tight text-center group-data-[labels=off]/rail:w-[59px] group-data-[labels=off]/rail:flex-none group-data-[labels=off]/rail:opacity-0'
export const railLabelClass = `text-[11px] font-medium text-balance ${railTextClass}`
/** A second line under the name. */
export const railNoteClass = `text-[10px] whitespace-nowrap ${railTextClass}`

/** The icon rail at the left edge, as in Mirador and Kasane: each icon puts another
 *  panel beside the page image, which stays in view. In a low window it scrolls, without a bar that would take
 *  room from the buttons. */
export function EditorRail<Id extends string>({
  label,
  items,
  active,
  onSelect,
  labelsHidden = false,
  hidden = false,
  children,
}: EditorRailProps<Id>) {
  const nav = (
    <nav
      aria-label={label}
      data-labels={labelsHidden ? 'off' : 'on'}
      // A clicked button keeps the focus, which would hold the hidden rail open. The keyboard's focus stays.
      onClick={(e) => {
        const focused = document.activeElement
        if (hidden && e.detail > 0 && focused instanceof HTMLElement && e.currentTarget.contains(focused)) focused.blur()
      }}
      className={`group/rail flex flex-col flex-none ${labelsHidden ? 'w-9' : 'w-16'} overflow-x-hidden overflow-y-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden py-1 gap-0.5 border-r border-[var(--ds-border)] bg-[var(--ds-surface)] select-none ${
        hidden
          ? 'absolute inset-y-0 left-0 z-40 shadow-lg transition-transform -translate-x-full group-hover/edge:translate-x-0 group-focus-within/edge:translate-x-0'
          : ''
      }`}
    >
      {children}
      {items.map(({ id, label, icon: Icon, badge }) => (
        <button
          key={id}
          type="button"
          title={label}
          aria-pressed={active === id}
          data-testid={`left-tab-${id}`}
          onClick={() => onSelect(id)}
          className={`${railItemClass} ${
            active === id
              ? 'bg-[var(--ds-primary)] text-white'
              : 'text-[var(--ds-fg-muted)] hover:text-[var(--ds-fg)] hover:bg-[var(--ds-surface-2)]'
          }`}
        >
          <Icon aria-hidden className={`w-5 h-5 ${railIconClass}`} />
          <span className={railLabelClass}>{label}</span>
          {badge && <span className="text-[11px] leading-tight text-center group-data-[labels=off]/rail:absolute group-data-[labels=off]/rail:bottom-0 group-data-[labels=off]/rail:text-[9px]">{badge}</span>}
        </button>
      ))}
    </nav>
  )
  if (!hidden) return nav
  // The strip stays: something to point at (or tap), and it holds the focus for the keyboard.
  return (
    <div className="group/edge relative flex-none w-3 bg-[var(--ds-surface-2)] border-r border-[var(--ds-border)]" data-testid="rail-edge" tabIndex={-1}>
      <span aria-hidden className="absolute top-1/2 left-1 h-10 w-1 -translate-y-1/2 rounded bg-[var(--ds-fg-muted)] opacity-50" />
      {nav}
    </div>
  )
}
