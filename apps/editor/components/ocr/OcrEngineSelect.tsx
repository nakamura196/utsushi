'use client'

import { useId } from 'react'
import { useTranslations } from 'use-intl'
import { Download, ExternalLink } from 'lucide-react'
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
  // An engine on the user's own machine needs its server started first. Say where to
  // get it here, not only in the error afterwards: the Local OCR app first, the older
  // launcher zip second.
  const server = selected?.modelLoad.kind === 'local-server' ? selected.modelLoad : null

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
      {server?.app && (
        <a
          href={server.app}
          target="_blank"
          rel="noopener noreferrer"
          data-testid="ocr-local-app"
          className="flex items-center gap-2 text-xs text-[var(--ds-primary)] hover:underline"
        >
          <ExternalLink aria-hidden className="w-3.5 h-3.5 flex-shrink-0" />
          {t('localAppLink')}
        </a>
      )}
      {server?.launcher && (
        <a
          href={server.launcher}
          download
          data-testid="ocr-launcher-download"
          className="flex items-center gap-2 text-xs text-[var(--ds-primary)] hover:underline"
        >
          <Download aria-hidden className="w-3.5 h-3.5 flex-shrink-0" />
          {t('launcherDownload')}
        </a>
      )}
    </div>
  )
}
