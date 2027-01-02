import { useState, type ReactNode } from 'react'
import { useTranslations } from 'use-intl'
import { ChevronDown, HelpCircle, ScanText, Trash2 } from 'lucide-react'
import { Link } from '@/src/i18n/navigation'
import { useTheme } from '@/components/providers/ThemeProvider'
import { LayoutToggle, type Layout } from '@/components/ui/LayoutToggle'
import { languages, useSwitchLanguage } from '@/components/ui/LanguageSwitcher'
import { LEADING_CLASSES, LINE_PADDING_CLASSES, TEXT_SIZE_CLASSES, type LineSpacing, type TextView } from '@/lib/use-text-view'
import type { EditorView } from '@/lib/use-editor-view'

interface SettingsPanelProps {
  layout: Layout
  onLayoutChange: (next: Layout) => void
  textView: TextView
  view: EditorView
}

function Choice({ label, pressed, onClick, children }: { label?: string; pressed: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={pressed}
      onClick={onClick}
      className={`px-3 py-1.5 text-sm rounded border transition-colors cursor-pointer ${
        pressed
          ? 'border-[var(--ds-primary)] bg-[var(--ds-primary)] text-white'
          : 'border-[var(--ds-border)] text-[var(--ds-fg)] hover:bg-[var(--ds-surface-2)]'
      }`}
    >
      {children}
    </button>
  )
}

function Group({ label, children }: { label: string; children: ReactNode }) {
  return (
    <section role="group" aria-label={label} className="flex flex-col gap-2">
      <h3 className="text-sm font-medium text-[var(--ds-fg)]">{label}</h3>
      <div className="flex flex-wrap items-center gap-2">{children}</div>
    </section>
  )
}

/** A few lines as they will be in the list, with their details: the text itself is behind this panel. */
function LinesPreview({ size, spacing }: Pick<TextView, 'size' | 'spacing'>) {
  const ts = useTranslations('Editor.settings')
  const roomy = spacing === 3
  const icon = roomy ? 'w-5 h-5 m-1' : 'w-4 h-4 m-0.5'
  return (
    <div data-testid="text-preview" className={`flex flex-col ${['gap-0.5', 'gap-0.5', 'gap-1', 'gap-7.5'][spacing]} max-w-sm text-[var(--ds-fg)] ${TEXT_SIZE_CLASSES[size]} ${LEADING_CLASSES[spacing]}`}>
      {ts('sampleText').split('\n').map((line, i) => (
        <div key={line} className={`flow-root rounded border border-[var(--ds-border)] bg-[var(--ds-surface)] ${LINE_PADDING_CLASSES[spacing]}`}>
          <p className={spacing === 0 ? 'inline' : ''}>{line}</p>
          <div className={`${spacing === 0 ? 'float-right ml-1.5' : ''} ${roomy ? 'mt-1' : ''} flex items-center justify-between gap-2 text-xs text-[var(--ds-fg-muted)]`}>
            <span>line #{i + 1}</span>
            <span aria-hidden className="flex items-center gap-1"><ScanText className={icon} /><Trash2 className={icon} /></span>
          </div>
        </div>
      ))}
    </div>
  )
}

/** How the editor looks: text size, line spacing, layout, theme and language. */
export function SettingsPanel({ layout, onLayoutChange, textView, view }: SettingsPanelProps) {
  const t = useTranslations('Editor')
  const ts = useTranslations('Editor.settings')
  const { resolvedTheme, setTheme } = useTheme()
  const { currentLocale, switchTo } = useSwitchLanguage()
  // In a narrow panel the sample is opened by a button.
  const [sampleOpen, setSampleOpen] = useState(false)
  const sizes = [ts('sizeSmall'), ts('sizeNormal'), ts('sizeLarge'), ts('sizeLargest')]

  return (
    <div className="h-full overflow-y-auto p-4 flex flex-col gap-6 bg-[var(--ds-bg)]" data-testid="settings-panel">
      <h2 className="text-lg font-medium text-[var(--ds-fg)]">{t('leftPanel.settings')}</h2>

      {/* The sample is beside the two choices it shows as long as its widest form fits (the largest text in the closest lines). */}
      <div className="@container">
        <div className="flex flex-col gap-x-5 gap-y-6 @min-[25.5rem]:grid @min-[25.5rem]:grid-cols-[auto_minmax(11.75rem,1fr)]">
          <div className="flex flex-col gap-6">
            <Group label={ts('textSize')}>
              {sizes.map((label, i) => (
                <Choice key={label} pressed={textView.size === i} onClick={() => textView.setSize(i)}>
                  {label}
                </Choice>
              ))}
            </Group>
            <Group label={ts('lineSpacing')}>
              {[ts('spacingSmall'), ts('spacingMedium'), ts('spacingLarge'), ts('spacingLargest')].map((label, i) => (
                // Named with the group: "small" alone is also a text size.
                <Choice key={label} label={`${ts('lineSpacing')}: ${label}`} pressed={textView.spacing === i} onClick={() => textView.setSpacing(i as LineSpacing)}>
                  {label}
                </Choice>
              ))}
              {/* w-0 min-w-full: as wide as the buttons, not wider. */}
              {textView.spacing === 0 && <p className="w-0 min-w-full text-xs text-[var(--ds-fg-muted)]">{ts('spacingSmallHint')}</p>}
            </Group>
          </div>
          <div className="flex flex-col gap-2">
            <button
              type="button"
              aria-expanded={sampleOpen}
              onClick={() => setSampleOpen(!sampleOpen)}
              className="inline-flex cursor-pointer items-center gap-1 self-start text-sm text-[var(--ds-primary)] hover:underline @min-[25.5rem]:hidden"
            >
              <ChevronDown aria-hidden className={`h-4 w-4 transition-transform ${sampleOpen ? 'rotate-180' : ''}`} />
              {ts('showSample')}
            </button>
            <div className={`${sampleOpen ? '' : 'hidden'} @min-[25.5rem]:block`}>
              <LinesPreview size={textView.size} spacing={textView.spacing} />
            </div>
          </div>
        </div>
      </div>

      <Group label={t('layout')}>
        <LayoutToggle value={layout} onChange={onLayoutChange} />
      </Group>
      <Group label={ts('pageNav')}>
        <Choice pressed={!view.pageNavReversed} onClick={() => view.setPageNavReversed(false)}>{ts('pageNavRight')}</Choice>
        <Choice pressed={view.pageNavReversed} onClick={() => view.setPageNavReversed(true)}>{ts('pageNavLeft')}</Choice>
      </Group>
      <Group label={ts('rail')}>
        <Choice pressed={!view.railHidden} onClick={() => view.setRailHidden(false)}>{ts('railShown')}</Choice>
        <Choice pressed={view.railHidden} onClick={() => view.setRailHidden(true)}>{ts('railHidden')}</Choice>
        {view.railHidden && <p className="w-full text-xs text-[var(--ds-fg-muted)]">{ts('railHiddenHint')}</p>}
      </Group>
      <Group label={ts('railLabels')}>
        <Choice pressed={!view.railLabelsHidden} onClick={() => view.setRailLabelsHidden(false)}>{ts('railLabelsShown')}</Choice>
        <Choice pressed={view.railLabelsHidden} onClick={() => view.setRailLabelsHidden(true)}>{ts('railLabelsHidden')}</Choice>
      </Group>
      <Group label={ts('overview')}>
        <Choice pressed={!view.overviewHidden} onClick={() => view.setOverviewHidden(false)}>{ts('imagePartShown')}</Choice>
        <Choice pressed={view.overviewHidden} onClick={() => view.setOverviewHidden(true)}>{ts('imagePartHidden')}</Choice>
      </Group>
      <Group label={ts('imageButtons')}>
        <Choice pressed={!view.imageButtonsHidden} onClick={() => view.setImageButtonsHidden(false)}>{ts('imagePartShown')}</Choice>
        <Choice pressed={view.imageButtonsHidden} onClick={() => view.setImageButtonsHidden(true)}>{ts('imagePartHidden')}</Choice>
      </Group>
      <Group label={ts('wheel')}>
        <Choice pressed={!view.wheelPans} onClick={() => view.setWheelPans(false)}>{ts('wheelZooms')}</Choice>
        <Choice pressed={view.wheelPans} onClick={() => view.setWheelPans(true)}>{ts('wheelPans')}</Choice>
        <p className="w-full text-xs text-[var(--ds-fg-muted)]">{ts(view.wheelPans ? 'wheelPansHint' : 'wheelZoomsHint')}</p>
      </Group>
      <Group label={ts('theme')}>
        <Choice pressed={resolvedTheme !== 'dark'} onClick={() => setTheme('light')}>{ts('themeLight')}</Choice>
        <Choice pressed={resolvedTheme === 'dark'} onClick={() => setTheme('dark')}>{ts('themeDark')}</Choice>
      </Group>
      <Group label={t('language')}>
        {languages.map(({ code, name }) => (
          <Choice key={code} pressed={currentLocale === code} onClick={() => currentLocale !== code && switchTo(code)}>
            {name}
          </Choice>
        ))}
      </Group>

      <Link href="/docs" className="inline-flex items-center gap-2 text-sm text-[var(--ds-primary)] hover:underline">
        <HelpCircle aria-hidden className="w-4 h-4" />
        {ts('help')}
      </Link>
    </div>
  )
}
