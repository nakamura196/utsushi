'use client'

import { useState } from 'react'
import { useTranslations } from 'next-intl'
import { buttonClass } from '@nakamura196/react-ui'
import { Loader2, ScanText } from 'lucide-react'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog'
import { OcrEngineSelect } from './OcrEngineSelect'
import type { UseOcr } from '@/lib/ocr/useOcr'
import type { CropContext } from '@/lib/ocr/crop'
import type { OcrDetection, OcrResult } from '@/lib/ocr/types'

interface OcrModalProps {
  open: boolean
  onClose: () => void
  ocr: UseOcr
  cropContext: CropContext | null
  onApply: (detections: OcrDetection[]) => void
}

/** Full-page OCR: pick an engine, run it on the whole page image, preview the
 *  result, then apply detections as new zones + lines. */
export function OcrModal({ open, onClose, ocr, cropContext, onApply }: OcrModalProps) {
  const t = useTranslations('Ocr')
  const [result, setResult] = useState<OcrResult | null>(null)

  const busy = ocr.status === 'initializing' || ocr.status === 'running'

  const reset = () => setResult(null)

  const handleClose = () => {
    if (busy) ocr.cancel()
    reset()
    onClose()
  }

  const handleRun = async () => {
    if (!cropContext) return
    setResult(null)
    try {
      const res = await ocr.recognizePage(cropContext)
      setResult(res)
    } catch {
      /* error surfaced via ocr.error */
    }
  }

  const handleApply = () => {
    if (!result) return
    onApply(result.detections)
    reset()
    onClose()
  }

  return (
    <Dialog open={open} onOpenChange={(o) => !o && handleClose()}>
      <DialogContent className="sm:max-w-[640px] max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{t('pageTitle')}</DialogTitle>
          <DialogDescription>{t('pageDescription')}</DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-4">
          <OcrEngineSelect
            engines={ocr.engines}
            engineId={ocr.engineId}
            onChange={ocr.setEngineId}
            disabled={busy}
          />

          {!cropContext && (
            <p className="text-sm text-[var(--ds-fg-muted)]">{t('noImage')}</p>
          )}

          <div>
            <button
              type="button"
              onClick={handleRun}
              disabled={busy || !cropContext}
              data-testid="ocr-run-button"
              className={buttonClass('primary', 'md', 'gap-2')}
            >
              {busy ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <ScanText className="w-4 h-4" />
              )}
              {busy ? t('running') : t('run')}
            </button>
          </div>

          {busy && ocr.progress?.message && (
            <p className="text-sm text-[var(--ds-fg-muted)]">{ocr.progress.message}</p>
          )}

          {ocr.status === 'error' && ocr.error && (
            <p className="text-sm text-red-600 dark:text-red-400">{ocr.error}</p>
          )}

          {result && (
            <div className="flex flex-col gap-2">
              <p className="text-sm text-[var(--ds-fg-muted)]">
                {t('detectionCount', { count: result.detections.length })}
              </p>
              <pre className="text-sm text-[var(--ds-fg)] font-mono bg-[var(--ds-surface-2)] p-3 rounded max-h-60 overflow-auto whitespace-pre-wrap">
                {result.text || t('noResult')}
              </pre>
            </div>
          )}
        </div>

        <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={handleClose}
            className={buttonClass('secondary', 'md')}
          >
            {t('cancel')}
          </button>
          <button
            type="button"
            onClick={handleApply}
            disabled={!result || result.detections.length === 0}
            data-testid="ocr-apply-button"
            className={buttonClass('primary', 'md')}
          >
            {t('apply')}
          </button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
