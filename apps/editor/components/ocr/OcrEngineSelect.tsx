'use client'

import { useId } from 'react'
import { useTranslations } from 'use-intl'
import type { OcrEngineMeta } from '@/lib/ocr/types'

interface OcrEngineSelectProps {
  engines: OcrEngineMeta[]
  engineId: string
  onChange: (id: string) => void
  disabled?: boolean
}

/** A <select> for picking the OCR engine (used in the OCR panels).
 *  Bound to the shared `ocr.engineId`. Labels come from the `Ocr` namespace. */
export function OcrEngineSelect({
  engines,
  engineId,
  onChange,
  disabled,
}: OcrEngineSelectProps) {
  const t = useTranslations('Ocr')
  const id = useId() // two OCR panels are mounted at once
  const selected = engines.find((e) => e.id === engineId)

  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-sm font-medium text-[var(--ds-fg)]">
        {t('engineLabel')}
      </label>
      <select
        id={id}
        data-testid="ocr-engine"
        value={engineId}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
        className="rounded border border-[var(--ds-border)] bg-[var(--ds-bg)] text-[var(--ds-fg)] px-2 py-1.5 text-sm disabled:opacity-50"
      >
        {engines.map((engine) => (
          <option key={engine.id} value={engine.id}>
            {t(engine.labelKey)}
            {engine.experimental ? ' (experimental)' : ''}
          </option>
        ))}
      </select>
      {selected && (
        <p className="text-xs text-[var(--ds-fg-muted)]">
          {t(`modelLoad.${selected.modelLoad.kind}`)}
        </p>
      )}
    </div>
  )
}
