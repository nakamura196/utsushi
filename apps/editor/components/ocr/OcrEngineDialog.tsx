'use client'

import { useTranslations } from 'next-intl'
import { Check } from 'lucide-react'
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
      </DialogContent>
    </Dialog>
  )
}
