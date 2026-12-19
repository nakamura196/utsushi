'use client'

import { useEffect, useState } from 'react'
import { useTranslations } from 'use-intl'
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
import { zonesInRange, type OcrLineAttrs } from '@/lib/ocr/apply'
import { ComboboxInput } from '@/components/ui/ComboboxInput'
import type { TEIZone } from '@tei-iiif-editor/shared-types'

interface OcrModalProps {
  open: boolean
  onClose: () => void
  ocr: UseOcr
  cropContext: CropContext | null
  /** The zone selected on the image, offered as the range to read. */
  selectedZone?: TEIZone | null
  /** The zones on the page, to tell how many a range read would replace. */
  pageZones?: TEIZone[]
  /** Types and subtypes already used in the document, offered as choices. */
  availableTypes?: string[]
  availableSubtypes?: string[]
  /** `rangeZoneId` is set when only that zone was read; the caller replaces
   *  it with the detected lines. `attrs` are the type and subtype to give every
   *  line read. */
  onApply: (detections: OcrDetection[], rangeZoneId?: string, attrs?: OcrLineAttrs) => void
  /** Switch to re-reading many pages; absent for one-page documents. */
  onOpenBook?: () => void
}

/** Full-page OCR: pick an engine, run it on the whole page image — or only
 *  inside the selected zone, for pages the engine cannot read whole — preview
 *  the result, then apply detections as new zones + lines. */
export function OcrModal({
  open,
  onClose,
  ocr,
  cropContext,
  selectedZone,
  pageZones = [],
  availableTypes = [],
  availableSubtypes = [],
  onApply,
  onOpenBook,
}: OcrModalProps) {
  const t = useTranslations('Ocr')
  const [result, setResult] = useState<OcrResult | null>(null)
  const [scope, setScope] = useState<'page' | 'range'>('page')
  // The zone that was actually read, so applying replaces that one even if
  // the selection moves meanwhile.
  const [readZoneId, setReadZoneId] = useState<string | undefined>()
  // Type and subtype for the lines read. Kept while the editor is open, so a
  // run of pages of the same kind (e.g. onshaku) needs them chosen only once.
  const [lineType, setLineType] = useState('line')
  const [lineSubtype, setLineSubtype] = useState('')

  // Default to the selected zone when the dialog opens with one.
  useEffect(() => {
    if (open) setScope(selectedZone ? 'range' : 'page')
  }, [open, selectedZone])

  const range = scope === 'range' && selectedZone ? selectedZone : null

  const busy = ocr.status === 'initializing' || ocr.status === 'running'
  // A whole-page reading takes the place of everything on the page.
  const replaceCount = range ? zonesInRange(pageZones, range).length : pageZones.length
  const notes = result ? checkNotes(result) : []

  const reset = () => {
    setResult(null)
    setReadZoneId(undefined)
  }

  const handleClose = () => {
    if (busy) ocr.cancel()
    reset()
    onClose()
  }

  const handleRun = async () => {
    if (!cropContext) return
    reset()
    try {
      const res = await ocr.recognizePage(cropContext, undefined, range)
      setResult(res)
      setReadZoneId(range?.id)
    } catch {
      /* error surfaced via ocr.error */
    }
  }

  const handleApply = () => {
    if (!result) return
    onApply(result.detections, readZoneId, { type: lineType, subtype: lineSubtype })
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

          <fieldset className="flex flex-col gap-1" disabled={busy}>
            <legend className="text-sm font-medium text-[var(--ds-fg)] mb-1">
              {t('rangeLabel')}
            </legend>
            <label className="flex items-center gap-2 text-sm text-[var(--ds-fg)]">
              <input
                type="radio"
                name="ocr-scope"
                checked={scope === 'page'}
                onChange={() => setScope('page')}
                data-testid="ocr-scope-page"
              />
              {t('rangeWhole')}
            </label>
            <label
              className={`flex items-center gap-2 text-sm ${
                selectedZone ? 'text-[var(--ds-fg)]' : 'text-[var(--ds-fg-muted)]'
              }`}
            >
              <input
                type="radio"
                name="ocr-scope"
                checked={scope === 'range'}
                onChange={() => setScope('range')}
                disabled={!selectedZone}
                data-testid="ocr-scope-range"
              />
              {t('rangeSelected')}
            </label>
            <p className="text-xs text-[var(--ds-fg-muted)]">
              {selectedZone ? t('rangeSelectedNote') : t('rangeHint')}
            </p>
            {replaceCount > 0 && (
              <p className="text-xs text-[var(--ds-fg-muted)]" data-testid="ocr-replace-note">
                {t(range ? 'rangeReplaceNote' : 'pageReplaceNote', { count: replaceCount })}
              </p>
            )}
          </fieldset>

          <fieldset className="flex flex-col gap-1">
            <legend className="text-sm font-medium text-[var(--ds-fg)] mb-1">
              {t('lineAttrsLabel')}
            </legend>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="ocr-line-type" className="block text-xs font-medium mb-1 text-[var(--ds-fg)]">
                  {t('lineType')}
                </label>
                <ComboboxInput
                  id="ocr-line-type"
                  value={lineType}
                  onChange={setLineType}
                  options={availableTypes}
                  placeholder="line"
                  className="w-full p-2 text-sm border rounded dark:bg-[var(--ds-surface-2)] dark:border-[var(--ds-border)] dark:text-white"
                />
              </div>
              <div>
                <label htmlFor="ocr-line-subtype" className="block text-xs font-medium mb-1 text-[var(--ds-fg)]">
                  {t('lineSubtype')}
                </label>
                <ComboboxInput
                  id="ocr-line-subtype"
                  value={lineSubtype}
                  onChange={setLineSubtype}
                  options={availableSubtypes}
                  placeholder={t('lineSubtypeNone')}
                  className="w-full p-2 text-sm border rounded dark:bg-[var(--ds-surface-2)] dark:border-[var(--ds-border)] dark:text-white"
                />
              </div>
            </div>
            <p className="text-xs text-[var(--ds-fg-muted)]">{t('lineAttrsNote')}</p>
          </fieldset>

          {!cropContext && (
            <p className="text-sm text-[var(--ds-fg-muted)]">{t('noImage')}</p>
          )}

          <div className="flex flex-wrap items-center gap-3">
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
            {onOpenBook && (
              <button
                type="button"
                onClick={() => {
                  handleClose()
                  onOpenBook()
                }}
                disabled={busy}
                data-testid="ocr-open-book"
                className={buttonClass('secondary', 'md')}
              >
                {t('book.open')}
              </button>
            )}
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
                {t('detectionCount', { count: result.detections.filter((d) => d.box).length })}
              </p>
              {notes.length > 0 && (
                <ul
                  className="text-sm text-amber-700 dark:text-amber-400 list-disc pl-5 flex flex-col gap-1"
                  data-testid="ocr-check-notes"
                >
                  {notes.map((n) => (
                    <li key={n.key}>{t(`check.${n.key}`, n.values)}</li>
                  ))}
                </ul>
              )}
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
            {t(replaceCount > 0 ? 'applyReplace' : 'apply')}
          </button>
        </div>
      </DialogContent>
    </Dialog>
  )
}

/** What to tell the proofreader about a reading before they apply it: the
 *  engine's own check (Local OCR 0.1.6+) and any lines without a position.
 *  Exported for tests. */
export function checkNotes(
  result: OcrResult,
): { key: string; values?: Record<string, string | number> }[] {
  const notes: { key: string; values?: Record<string, string | number> }[] = []
  const problems = result.check?.problems ?? []
  for (const p of ['runaway', 'repeat', 'stopped_early']) {
    if (problems.includes(p)) notes.push({ key: p })
  }
  const unplaced = result.detections.filter((d) => !d.box).length
  // After a runaway every line is unplaced; that note already says so.
  if (unplaced > 0 && !problems.includes('runaway')) {
    notes.push({ key: 'unplaced', values: { count: unplaced } })
  }
  const got = result.detections.length
  const plain = result.check?.plainLines ?? 0
  if (plain > got) notes.push({ key: 'fewerLines', values: { plain, got } })
  const missed = result.missed ?? []
  if (missed.length > 0) {
    notes.push({ key: 'missed', values: { count: missed.length, lines: missed.join(' / ') } })
  }
  return notes
}
