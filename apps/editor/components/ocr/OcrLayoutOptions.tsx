import { useId } from 'react'
import { useTranslations } from 'use-intl'
import { SPACE_MODES, type UseOcr } from '@/lib/ocr/useOcr'

/** How the lines read are cut: single glosses, and empty spaces inside a line. Only
 *  shown for the engines it works with. */
export function OcrLayoutOptions({ ocr, disabled }: { ocr: UseOcr; disabled?: boolean }) {
  const t = useTranslations('Ocr.layout')
  const id = useId() // two OCR panels are mounted at once
  if (!ocr.engines.find((e) => e.id === ocr.engineId)?.refinesLayout) return null
  const { layout, setLayout } = ocr
  return (
    <fieldset className="flex flex-col gap-1 min-w-0" disabled={disabled} data-testid="ocr-layout">
      <label className="flex items-center gap-2 text-sm text-[var(--ds-fg)]">
        <input
          type="checkbox"
          checked={layout.glosses}
          onChange={(e) => setLayout({ ...layout, glosses: e.target.checked })}
          data-testid="ocr-layout-glosses"
        />
        {t('glosses')}
      </label>
      <p className="text-xs text-[var(--ds-fg-muted)]">{t('glossesNote')}</p>
      <label htmlFor={id} className="text-sm font-medium text-[var(--ds-fg)] mt-2">
        {t('spaces')}
      </label>
      <select
        id={id}
        value={layout.spaces}
        onChange={(e) => {
          const spaces = SPACE_MODES.find((m) => m === e.target.value)
          if (spaces) setLayout({ ...layout, spaces })
        }}
        data-testid="ocr-layout-spaces"
        className="rounded border border-[var(--ds-border)] bg-[var(--ds-bg)] text-[var(--ds-fg)] px-2 py-1.5 text-sm disabled:opacity-50"
      >
        {SPACE_MODES.map((mode) => (
          <option key={mode} value={mode}>
            {t(`spaceModes.${mode}`)}
          </option>
        ))}
      </select>
      <p className="text-xs text-[var(--ds-fg-muted)]">{t('spacesNote')}</p>
    </fieldset>
  )
}
