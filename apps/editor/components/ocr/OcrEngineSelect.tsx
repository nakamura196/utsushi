'use client'

import { useTranslations } from 'next-intl'
import type { OcrEngineMeta } from '@/lib/ocr/types'

interface OcrEngineSelectProps {
  engines: OcrEngineMeta[]
  engineId: string
  onChange: (id: string) => void
  disabled?: boolean
  /** DOM id for the <select> (must be unique when more than one is rendered). */
  id?: string
  /** Compact, single-row variant (label beside the select, no model-load note). */
  compact?: boolean
}

/** A <select> for picking the OCR engine, shared by the per-zone (panel) and
 *  full-page (modal) flows. Both bind to the same `ocr.engineId`, so the choice
 *  applies everywhere. Engine labels come from the `Ocr` i18n namespace. */
export function OcrEngineSelect({
  engines,
  engineId,
  onChange,
  disabled,
  id = 'ocr-engine',
  compact = false,
}: OcrEngineSelectProps) {
  const t = useTranslations('Ocr')
  const selected = engines.find((e) => e.id === engineId)

  const options = engines.map((engine) => (
    <option key={engine.id} value={engine.id}>
      {t(engine.labelKey)}
      {engine.experimental ? ' (experimental)' : ''}
    </option>
  ))

  if (compact) {
    return (
      <div className="flex items-center gap-2">
        <label htmlFor={id} className="text-xs text-[var(--ds-fg-muted)] whitespace-nowrap">
          {t('engineLabel')}
        </label>
        <select
          id={id}
          value={engineId}
          disabled={disabled}
          onChange={(e) => onChange(e.target.value)}
          title={selected ? t(`modelLoad.${selected.modelLoad.kind}`) : undefined}
          className="flex-1 min-w-0 rounded border border-[var(--ds-border)] bg-[var(--ds-bg)] text-[var(--ds-fg)] px-2 py-1 text-xs disabled:opacity-50"
        >
          {options}
        </select>
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-sm font-medium text-[var(--ds-fg)]">
        {t('engineLabel')}
      </label>
      <select
        id={id}
        value={engineId}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
        className="rounded border border-[var(--ds-border)] bg-[var(--ds-bg)] text-[var(--ds-fg)] px-2 py-1.5 text-sm disabled:opacity-50"
      >
        {options}
      </select>
      {selected && (
        <p className="text-xs text-[var(--ds-fg-muted)]">
          {t(`modelLoad.${selected.modelLoad.kind}`)}
        </p>
      )}
    </div>
  )
}
