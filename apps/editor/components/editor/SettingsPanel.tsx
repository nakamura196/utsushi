import type { ReactNode } from 'react'
import { useTranslations } from 'use-intl'
import { HelpCircle } from 'lucide-react'
import { Link } from '@/src/i18n/navigation'
import { useTheme } from '@/components/providers/ThemeProvider'
import { LayoutToggle, type Layout } from '@/components/ui/LayoutToggle'
import { languages, useSwitchLanguage } from '@/components/ui/LanguageSwitcher'
import { TEXT_SIZE_CLASSES, type TextView } from '@/lib/use-text-view'

interface SettingsPanelProps {
  layout: Layout
  onLayoutChange: (next: Layout) => void
  textView: TextView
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

/** How the editor looks: text size, line spacing, layout, theme and language. */
export function SettingsPanel({ layout, onLayoutChange, textView }: SettingsPanelProps) {
  const t = useTranslations('Editor')
  const ts = useTranslations('Editor.settings')
  const { resolvedTheme, setTheme } = useTheme()
  const { currentLocale, switchTo } = useSwitchLanguage()
  const sizes = [ts('sizeSmall'), ts('sizeNormal'), ts('sizeLarge'), ts('sizeLargest')]

  return (
    <div className="h-full overflow-y-auto p-4 flex flex-col gap-6 bg-[var(--ds-bg)]" data-testid="settings-panel">
      <h2 className="text-lg font-medium text-[var(--ds-fg)]">{t('leftPanel.settings')}</h2>

      <Group label={ts('textSize')}>
        {sizes.map((label, i) => (
          <Choice key={label} pressed={textView.size === i} onClick={() => textView.setSize(i)}>
            {label}
          </Choice>
        ))}
      </Group>
      <Group label={ts('lineSpacing')}>
        <Choice pressed={!textView.compact} onClick={() => textView.setCompact(false)}>{ts('spacingNormal')}</Choice>
        <Choice pressed={textView.compact} onClick={() => textView.setCompact(true)}>{ts('spacingCompact')}</Choice>
      </Group>
      {/* The text itself is behind this panel, so show here what it will look like. */}
      <div
        data-testid="text-preview"
        className={`rounded border border-[var(--ds-border)] bg-[var(--ds-surface)] px-3 text-[var(--ds-fg)] ${TEXT_SIZE_CLASSES[textView.size]} ${
          textView.compact ? 'leading-snug py-1' : 'leading-relaxed py-3'
        }`}
      >
        {ts('sampleText')}
      </div>

      <Group label={t('layout')}>
        <LayoutToggle value={layout} onChange={onLayoutChange} />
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
