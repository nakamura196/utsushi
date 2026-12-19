import { useMemo, useRef, useState } from 'react'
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
import type { OcrDetection } from '@/lib/ocr/types'
import { hasTypedLines } from '@/lib/ocr/apply'
import { formatPages, judgeReading, pagesWithText, parsePages, withoutFurniture, type PageNote } from '@/lib/ocr/batch'
import type { TEIPage } from '@tei-iiif-editor/shared-types'

/** Failures in a row after which the run stops: the OCR app was probably closed. */
const MAX_FAILURES = 3

export interface PageReading {
  pageIndex: number
  detections: OcrDetection[]
}

interface Outcome {
  page: number
  reading?: PageReading
  notes: PageNote[]
  error?: string
}

interface BookOcrModalProps {
  open: boolean
  onClose: () => void
  ocr: UseOcr
  pages: TEIPage[]
  /** Pages (from 0) someone has set a status on; left out unless asked for. */
  statusPages: ReadonlySet<number>
  cropContextOf: (page: TEIPage) => CropContext | null
  /** Replace the pages with their readings, as one edit. */
  onApply: (readings: PageReading[]) => void
}

/** Re-read many pages with the chosen engine. Nothing changes until the user
 *  applies the readings, and nothing is saved by it. */
export function BookOcrModal({ open, onClose, ocr, pages, statusPages, cropContextOf, onApply }: BookOcrModalProps) {
  const t = useTranslations('Ocr')
  const tb = useTranslations('Ocr.book')
  const [spec, setSpec] = useState<string | null>(null)
  const [needle, setNeedle] = useState('')
  const [includeWorked, setIncludeWorked] = useState(false)
  const [outcomes, setOutcomes] = useState<Outcome[]>([])
  const [running, setRunning] = useState<{ done: number; total: number; page: number; minutes: number | null } | null>(null)
  const [stopped, setStopped] = useState(false)
  /** Pages whose tick the user changed. */
  const [flipped, setFlipped] = useState<ReadonlySet<number>>(new Set())
  const [ranWith, setRanWith] = useState<string | null>(null)
  const cancelled = useRef(false)

  const shownSpec = spec ?? (pages.length ? formatPages(pages.map((_, i) => i + 1)) : '')
  const chosen = useMemo(() => parsePages(shownSpec, pages.length), [shownSpec, pages.length])
  const worked = useMemo(
    () => new Set((chosen ?? []).filter((n) => statusPages.has(n - 1) || hasTypedLines(pages[n - 1]))),
    [chosen, pages, statusPages],
  )
  const targets = (chosen ?? []).filter((n) => includeWorked || !worked.has(n))
  const found = useMemo(() => pagesWithText(pages, needle), [pages, needle])

  const readings = outcomes.flatMap((o) => (o.reading ? [o.reading] : []))
  // A page that would lose long lines is left out until the user ticks it.
  const isLossy = (o: Outcome) => o.notes.some((n) => n.key === 'lost')
  const isIncluded = (o: Outcome) => isLossy(o) === flipped.has(o.page)
  const included = outcomes.flatMap((o) => (o.reading && isIncluded(o) ? [o.reading] : []))
  const leftOut = readings.length - included.length
  const toggle = (page: number) =>
    setFlipped((prev) => {
      const next = new Set(prev)
      if (!next.delete(page)) next.add(page)
      return next
    })
  const toCheck = withoutFurniture(outcomes).filter((o) => o.error || o.notes.length > 0)
  const busy = running !== null
  // After a stop, the same engine goes on with the pages it has not read.
  const read = new Set(readings.map((r) => r.pageIndex + 1))
  const unread = targets.filter((n) => !read.has(n))
  const resuming = ranWith === ocr.engineId && unread.length > 0 && unread.length < targets.length

  const handleRun = async () => {
    cancelled.current = false
    const queue = resuming ? unread : targets
    const before = targets.length - queue.length
    const started = Date.now()
    setRanWith(ocr.engineId)
    setOutcomes((prev) => (resuming ? prev.filter((o) => o.reading) : []))
    if (!resuming) setFlipped(new Set())
    setStopped(false)
    let failures = 0
    for (const [done, page] of queue.entries()) {
      if (cancelled.current) break
      // Two pages in, the pace is a fair guess (the first one also loads the model).
      const minutes = done < 2 ? null : Math.ceil(((Date.now() - started) / done / 60_000) * (queue.length - done))
      setRunning({ done: before + done, total: targets.length, page, minutes })
      let outcome: Outcome
      const ctx = cropContextOf(pages[page - 1])
      if (!ctx) {
        outcome = { page, notes: [], error: t('noImage') }
      } else {
        try {
          const result = await ocr.recognizePage(ctx)
          if (cancelled.current) break
          const { usable, notes } = judgeReading(pages[page - 1], result)
          outcome = {
            page,
            notes,
            ...(usable ? { reading: { pageIndex: page - 1, detections: result.detections } } : {}),
          }
          failures = 0
        } catch (e) {
          if (cancelled.current) break
          outcome = { page, notes: [], error: ocr.describeError(e) }
          failures += 1
        }
      }
      setOutcomes((prev) => [...prev, outcome])
      if (failures >= MAX_FAILURES) {
        setStopped(true)
        break
      }
    }
    ocr.cancel() // back to idle, so a failed page does not show up in the page dialog
    setRunning(null)
  }

  const handleStop = () => {
    cancelled.current = true
    ocr.cancel()
  }

  const handleClose = () => {
    handleStop()
    setOutcomes([])
    setFlipped(new Set())
    setStopped(false)
    setRanWith(null)
    setSpec(null)
    onClose()
  }

  const handleApply = () => {
    onApply(included)
    handleClose()
  }

  const noteText = (n: PageNote) => {
    if (n.key === 'missed' || n.key === 'lost') return tb(`notes.${n.key}`, { count: n.lines.length, lines: n.lines.join(' / ') })
    if (n.key === 'unplaced') return tb('notes.unplaced', { count: n.count })
    if (n.key === 'length') return tb('notes.length', { before: n.before, after: n.after })
    return tb(`notes.${n.key}`)
  }

  return (
    // A run can take half an hour: only the button closes the dialog, not a stray click or Escape.
    <Dialog open={open} onOpenChange={(o) => !o && !busy && !outcomes.length && handleClose()}>
      <DialogContent className="sm:max-w-[640px] max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{tb('title')}</DialogTitle>
          <DialogDescription>{tb('description')}</DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-4">
          <OcrEngineSelect engines={ocr.engines} engineId={ocr.engineId} onChange={ocr.setEngineId} disabled={busy} />

          <fieldset className="flex flex-col gap-2" disabled={busy}>
            <label htmlFor="book-ocr-pages" className="text-sm font-medium text-[var(--ds-fg)]">
              {tb('pages', { total: pages.length })}
            </label>
            <input
              id="book-ocr-pages"
              value={shownSpec}
              onChange={(e) => setSpec(e.target.value)}
              className="w-full p-2 text-sm border rounded dark:bg-[var(--ds-surface-2)] dark:border-[var(--ds-border)] dark:text-white"
            />
            <div className="flex gap-2 items-center">
              <input
                aria-label={tb('find')}
                placeholder={tb('find')}
                value={needle}
                onChange={(e) => setNeedle(e.target.value)}
                className="flex-1 p-2 text-sm border rounded dark:bg-[var(--ds-surface-2)] dark:border-[var(--ds-border)] dark:text-white"
              />
              <button
                type="button"
                disabled={!found.length}
                onClick={() => setSpec(formatPages(found))}
                className={buttonClass('secondary', 'sm')}
              >
                {tb('findApply', { count: found.length })}
              </button>
            </div>
            <label className="flex items-center gap-2 text-sm text-[var(--ds-fg)]">
              <input type="checkbox" checked={includeWorked} onChange={(e) => setIncludeWorked(e.target.checked)} />
              {tb('includeWorked')}
            </label>
            <p className="text-xs text-[var(--ds-fg-muted)]" data-testid="book-ocr-targets">
              {chosen
                ? tb('targets', { count: targets.length, skipped: chosen.length - targets.length })
                : tb('badPages')}
            </p>
          </fieldset>

          <div className="flex items-center gap-3">
            {busy ? (
              <button type="button" onClick={handleStop} className={buttonClass('secondary', 'md', 'gap-2')}>
                <Loader2 className="w-4 h-4 animate-spin" />
                {tb('stop')}
              </button>
            ) : (
              <button
                type="button"
                onClick={handleRun}
                disabled={!targets.length}
                data-testid="book-ocr-run"
                className={buttonClass('primary', 'md', 'gap-2')}
              >
                <ScanText className="w-4 h-4" />
                {resuming ? tb('resume', { count: unread.length }) : tb('run', { count: targets.length })}
              </button>
            )}
            {running && (
              <span className="text-sm text-[var(--ds-fg-muted)]" role="status">
                {tb('progress', { page: running.page, done: running.done, total: running.total })}
                {running.minutes !== null && ` ${tb('timeLeft', { minutes: running.minutes })}`}
              </span>
            )}
          </div>
          {running && (
            <progress
              className="w-full accent-blue-600"
              aria-label={tb('title')}
              value={running.done}
              max={running.total}
            />
          )}

          {outcomes.length > 0 && (
            <div className="flex flex-col gap-2" data-testid="book-ocr-results">
              {stopped && <p className="text-sm text-red-600 dark:text-red-400">{tb('stopped')}</p>}
              <p className="text-sm text-[var(--ds-fg)]">
                {tb('summary', { read: readings.length, check: toCheck.length })}
              </p>
              {leftOut > 0 && (
                <p className="text-sm text-[var(--ds-fg)]" data-testid="book-ocr-left-out">
                  {tb('leftOut', { count: leftOut })}
                </p>
              )}
              {toCheck.length > 0 && (
                <ul className="flex flex-col gap-2 text-sm text-amber-700 dark:text-amber-400 max-h-60 overflow-auto">
                  {toCheck.map((o) => (
                    <li key={o.page}>
                      <label className="flex items-start gap-2">
                        <input
                          type="checkbox"
                          className="mt-1 shrink-0"
                          aria-label={tb('include', { page: o.page })}
                          checked={!!o.reading && isIncluded(o)}
                          disabled={!o.reading}
                          onChange={() => toggle(o.page)}
                        />
                        <span>
                          {tb('page', { page: o.page })}: {o.error ?? o.notes.map(noteText).join(' / ')}
                          {!(o.reading && isIncluded(o)) && ` ${tb('kept')}`}
                        </span>
                      </label>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>

        <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-2">
          <button type="button" onClick={handleClose} className={buttonClass('secondary', 'md')}>
            {t('cancel')}
          </button>
          <button
            type="button"
            onClick={handleApply}
            disabled={busy || !included.length}
            data-testid="book-ocr-apply"
            className={buttonClass('primary', 'md')}
          >
            {tb('apply', { count: included.length })}
          </button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
