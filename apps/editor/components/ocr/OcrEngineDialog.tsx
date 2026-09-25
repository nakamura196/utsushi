'use client'

import { useTranslations } from 'next-intl'
import { Check, Download, ExternalLink } from 'lucide-react'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog'
import type { OcrEngineMeta } from '@/lib/ocr/types'

interface OcrEngineDialogProps {
  open: boolean
  onClose: () => void
  engines: OcrEngineMeta[]
  engineId: string
  onChange: (id: string) => void
}

/** Pick the OCR engine from a dialog. The chosen engine is shared by both the
 *  per-zone and full-page OCR flows (`ocr.engineId`). */
export function OcrEngineDialog({
  open,
  onClose,
  engines,
  engineId,
  onChange,
}: OcrEngineDialogProps) {
  const t = useTranslations('Ocr')

  // An engine that talks to a server on the user's own machine needs that
  // server started first. Point to it here, where they pick it, rather than
  // only in the error they hit afterwards: the Local OCR app first, the older
  // launcher zip second. The links sit outside the option buttons because an
  // anchor cannot live inside a button.
  const launcher = engines.find(
    (e) => e.modelLoad.kind === 'local-server' && (e.modelLoad.app || e.modelLoad.launcher),
  )?.modelLoad as { app?: string; launcher?: string } | undefined

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-[440px]">
        <DialogHeader>
          <DialogTitle>{t('engineLabel')}</DialogTitle>
          <DialogDescription>{t('engineDialogDescription')}</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-2" role="radiogroup">
          {engines.map((engine) => {
            const selected = engine.id === engineId
            return (
              <button
                key={engine.id}
                type="button"
                role="radio"
                aria-checked={selected}
                data-testid={`ocr-engine-option-${engine.id}`}
                onClick={() => {
                  onChange(engine.id)
                  onClose()
                }}
                className={`flex items-start gap-3 text-left rounded-lg border p-3 transition-colors cursor-pointer ${
                  selected
                    ? 'border-[var(--ds-primary)] bg-[var(--ds-surface-2)]'
                    : 'border-[var(--ds-border)] hover:bg-[var(--ds-surface)]'
                }`}
              >
                <div className="flex-1 min-w-0">
                  <div className="text-sm font-medium text-[var(--ds-fg)]">
                    {t(engine.labelKey)}
                    {engine.experimental ? ' (experimental)' : ''}
                  </div>
                  <div className="text-xs text-[var(--ds-fg-muted)] mt-0.5">
                    {t(`modelLoad.${engine.modelLoad.kind}`)}
                  </div>
                </div>
                {selected && (
                  <Check className="w-4 h-4 text-[var(--ds-primary)] mt-0.5 flex-shrink-0" />
                )}
              </button>
            )
          })}
        </div>
        {launcher?.app && (
          <a
            href={launcher.app}
            target="_blank"
            rel="noopener noreferrer"
            data-testid="ocr-local-app"
            className="flex items-center gap-2 text-xs text-[var(--ds-primary)] hover:underline"
          >
            <ExternalLink className="w-3.5 h-3.5 flex-shrink-0" />
            {t('localAppLink')}
          </a>
        )}
        {launcher?.launcher && (
          <a
            href={launcher.launcher}
            download
            data-testid="ocr-launcher-download"
            className="flex items-center gap-2 text-xs text-[var(--ds-primary)] hover:underline"
          >
            <Download className="w-3.5 h-3.5 flex-shrink-0" />
            {t('launcherDownload')}
          </a>
        )}
      </DialogContent>
    </Dialog>
  )
}
