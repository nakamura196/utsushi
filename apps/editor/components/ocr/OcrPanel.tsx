'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslations } from 'use-intl'
import { buttonClass } from '@nakamura196/react-ui'
import { Loader2, ScanText } from 'lucide-react'
import { OcrEngineSelect } from './OcrEngineSelect'
import { OcrLayoutOptions } from './OcrLayoutOptions'
import { ReadingCompare } from './ReadingCompare'
import type { UseOcr } from '@/lib/ocr/useOcr'
import type { CropContext } from '@/lib/ocr/crop'
import type { OcrDetection, OcrResult } from '@/lib/ocr/types'
import { zonesInRange, type OcrLineAttrs } from '@/lib/ocr/apply'
import { compareLines, pickLines, type PickedLine } from '@/lib/ocr/batch'
import { ComboboxInput } from '@/components/ui/ComboboxInput'
import type { TEIPage, TEIZone } from '@tei-iiif-editor/shared-types'

interface OcrPanelProps {
  ocr: UseOcr
  /** The page shown beside the panel, and its place in the document. */
  page: TEIPage
  pageIndex: number
  cropContext: CropContext | null
  /** The zone selected on the image, offered as the range to read. */
  selectedZone?: TEIZone | null
  /** Types and subtypes already used in the document, offered as choices. */
  availableTypes?: string[]
  availableSubtypes?: string[]
  /** Many pages are being read; this page has to wait. */
  blocked?: boolean
  /** `rangeZoneId` is set when only that zone was read; the caller replaces
   *  it with the detected lines. `attrs` are the type and subtype to give every
   *  line read. `picked` is set when some lines of the page are to stay. */
  onApply: (detections: OcrDetection[], rangeZoneId?: string, attrs?: OcrLineAttrs, picked?: PickedLine[]) => void
  /** Zones whose lines the reading would lose. */
  onHighlight: (zoneIds: string[]) => void
  onLineHover: (corresp: string | null) => void
}

const NO_ZONES: string[] = []
const NO_ROWS: ReadonlySet<number> = new Set()

/** OCR of the page shown: pick an engine, run it on the whole page image — or only
 *  inside the selected zone, for pages the engine cannot read whole — compare
 *  the result with the present text, then apply it as new zones + lines. */
export function OcrPanel({
  ocr,
  page,
  pageIndex,
  cropContext,
  selectedZone,
  availableTypes = [],
  availableSubtypes = [],
  blocked = false,
  onApply,
  onHighlight,
  onLineHover,
}: OcrPanelProps) {
  const t = useTranslations('Ocr')
  const tb = useTranslations('Ocr.book')
  const [read, setRead] = useState<{ result: OcrResult; rangeId?: string } | null>(null)
  const [running, setRunning] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [scope, setScope] = useState<'page' | 'range'>('page')
  // Type and subtype for the lines read. Kept while the document is open, so a
  // run of pages of the same kind (e.g. onshaku) needs them chosen only once.
  const [lineType, setLineType] = useState('line')
  const [lineSubtype, setLineSubtype] = useState('')
  // The run whose result is still wanted; a cancelled one may yet settle.
  const runRef = useRef(0)
  const cancelRef = useRef(ocr.cancel)
  cancelRef.current = ocr.cancel

  // Selecting a zone on the image offers it as the range.
  const selectedId = selectedZone?.id
  useEffect(() => {
    setScope(selectedId ? 'range' : 'page')
  }, [selectedId])

  const runningRef = useRef(false)
  const stop = useCallback(() => {
    runRef.current += 1
    if (runningRef.current) cancelRef.current()
    runningRef.current = false
  }, [])
  // A reading belongs to the page it was made from: another page starts afresh.
  useEffect(() => {
    setRead(null)
    setError(null)
    setRunning(false)
    return stop
  }, [pageIndex, stop])

  // The zone that was read is the one replaced, even if the selection moves
  // meanwhile. Without it (deleted since) there is no place for the result.
  const readZone = read?.rangeId ? page.zones.find((z) => z.id === read.rangeId) : undefined
  const result = read && (!read.rangeId || readZone) ? read.result : null
  const range = scope === 'range' && selectedZone ? selectedZone : null
  const target = result ? readZone : range
  // A whole-page reading takes the place of everything on the page.
  const replaceCount = target ? zonesInRange(page.zones, target).length : page.zones.length
  const notes = result ? checkNotes(result) : []
  const otherBusy = blocked || (!running && (ocr.status === 'initializing' || ocr.status === 'running'))

  // Only a whole-page reading can be set against the text of the page.
  const texts = useMemo(
    () => (result && !readZone && page.lines.some((l) => l.text.trim()) ? result.detections.map((d) => d.text) : null),
    [result, readZone, page],
  )
  const rows = useMemo(() => (texts ? compareLines(page, texts) : null), [page, texts])
  // The rows where the present text stays. They hold only for the rows they were
  // chosen on: an edit of the page or a new reading makes others.
  const [choice, setChoice] = useState<{ rows: typeof rows; kept: ReadonlySet<number> } | null>(null)
  const kept = rows && choice?.rows === rows ? choice.kept : NO_ROWS
  const lost = useMemo(() => (rows ?? []).flatMap((r, i) => (r.lost && !kept.has(i) ? r.now : [])), [rows, kept])
  useEffect(() => {
    onHighlight(lost.flatMap((l) => (l.corresp ? [l.corresp.replace(/^#/, '')] : [])))
    return () => onHighlight(NO_ZONES)
  }, [lost, onHighlight])

  const handleRun = async () => {
    if (!cropContext) return
    const run = ++runRef.current
    runningRef.current = true
    setRead(null)
    setError(null)
    setRunning(true)
    try {
      const res = await ocr.recognizePage(cropContext, undefined, range)
      if (run === runRef.current) setRead({ result: res, rangeId: range?.id })
    } catch (e) {
      if (run === runRef.current) setError(ocr.describeError(e))
    }
    if (run === runRef.current) {
      runningRef.current = false
      setRunning(false)
    }
  }

  const handleStop = () => {
    stop()
    setRunning(false)
  }

  const handleApply = () => {
    if (!result) return
    const attrs = { type: lineType, subtype: lineSubtype }
    if (rows && kept.size) {
      onApply(result.detections, undefined, attrs, pickLines(rows, kept, page.lines.length, result.detections.length))
    } else {
      onApply(result.detections, read?.rangeId, attrs)
    }
    setRead(null)
  }

  return (
    <div className="flex flex-col h-full min-h-0 bg-[var(--ds-bg)]" data-testid="ocr-panel">
      <div className="flex-1 min-h-0 overflow-y-auto p-4 flex flex-col gap-4">
        <div>
          <h2 className="text-lg font-medium text-[var(--ds-fg)]">{t('pageTitle')}</h2>
          <p className="text-xs text-[var(--ds-fg-muted)]">{t('pageDescription')}</p>
        </div>
        <OcrEngineSelect
          engines={ocr.engines}
          engineId={ocr.engineId}
          onChange={ocr.setEngineId}
          disabled={running}
        />
        <OcrLayoutOptions ocr={ocr} disabled={running} />

        <fieldset className="flex flex-col gap-1" disabled={running}>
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
              {t(target ? 'rangeReplaceNote' : 'pageReplaceNote', { count: replaceCount })}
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
          {running ? (
            <button type="button" onClick={handleStop} className={buttonClass('secondary', 'md', 'gap-2')}>
              <Loader2 className="w-4 h-4 animate-spin" />
              {tb('stop')}
            </button>
          ) : (
            <button
              type="button"
              onClick={handleRun}
              disabled={otherBusy || !cropContext}
              data-testid="ocr-run-button"
              className={buttonClass(result ? 'secondary' : 'primary', 'md', 'gap-2')}
            >
              <ScanText className="w-4 h-4" />
              {t('run')}
            </button>
          )}
          {(running || blocked) && (
            <span className="text-sm text-[var(--ds-fg-muted)]" role="status">
              {running ? (ocr.progress?.message ?? t('running')) : tb('busy')}
            </span>
          )}
        </div>

        {error && <p className="text-sm text-red-600 dark:text-red-400">{error}</p>}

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
            {lost.length > 0 && (
              <p className="text-sm text-red-700 dark:text-red-300" data-testid="ocr-lost-note">
                {tb('notes.lost', { count: lost.length })}
              </p>
            )}
            {rows ? (
              <ReadingCompare rows={rows} kept={kept} onKeptChange={(next) => setChoice({ rows, kept: next })} onLineHover={onLineHover} />
            ) : (
              <pre className="text-sm text-[var(--ds-fg)] font-mono bg-[var(--ds-surface-2)] p-3 rounded whitespace-pre-wrap">
                {result.text || t('noResult')}
              </pre>
            )}
          </div>
        )}
      </div>

      {result && (
        <div className="flex flex-wrap justify-end gap-2 p-3 border-t border-[var(--ds-border)]">
          <button type="button" onClick={() => setRead(null)} className={buttonClass('secondary', 'md')}>
            {tb('clear')}
          </button>
          <button
            type="button"
            onClick={handleApply}
            disabled={result.detections.length === 0 || (rows !== null && kept.size === rows.length)}
            data-testid="ocr-apply-button"
            className={buttonClass('primary', 'md')}
          >
            {t(replaceCount > 0 ? 'applyReplace' : 'apply')}
          </button>
        </div>
      )}
    </div>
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
