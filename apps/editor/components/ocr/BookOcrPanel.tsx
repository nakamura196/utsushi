import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslations } from 'use-intl'
import { buttonClass } from '@nakamura196/react-ui'
import { Loader2, ScanText } from 'lucide-react'
import { OcrEngineSelect } from './OcrEngineSelect'
import type { UseOcr } from '@/lib/ocr/useOcr'
import type { CropContext } from '@/lib/ocr/crop'
import type { OcrDetection } from '@/lib/ocr/types'
import { hasTypedLines } from '@/lib/ocr/apply'
import {
  compareLines,
  formatPages,
  judgeReading,
  pagesWithText,
  parsePages,
  withoutFurniture,
  type ComparedLine,
  type PageNote,
} from '@/lib/ocr/batch'
import type { TEIPage } from '@tei-iiif-editor/shared-types'

/** Failures in a row after which the run stops: the OCR app was probably closed. */
const MAX_FAILURES = 3

export interface PageReading {
  pageIndex: number
  detections: OcrDetection[]
}

interface Outcome {
  page: number
  engineId: string
  /** The page as it was when it was read. Pages are never changed in place, so a
   *  different object means that someone has edited the page since. */
  source: TEIPage
  reading?: PageReading
  notes: PageNote[]
  error?: string
  applied?: boolean
}

interface BookOcrPanelProps {
  ocr: UseOcr
  pages: TEIPage[]
  /** The page shown beside the panel; its reading is the one compared. */
  currentPageIndex: number
  onPageChange: (pageIndex: number) => void
  /** Pages (from 0) someone has set a status on; left out unless asked for. */
  statusPages: ReadonlySet<number>
  cropContextOf: (page: TEIPage) => CropContext | null
  /** Replace the pages with their readings, as one edit. */
  onApply: (readings: PageReading[]) => void
  /** "2 / 5" while reading, null otherwise. */
  onProgress: (progress: string | null) => void
  /** Zones of the current page whose lines the reading would lose. */
  onHighlight: (zoneIds: string[]) => void
  onLineHover: (corresp: string | null) => void
}

const NO_ZONES: string[] = []

/** Re-read many pages with the chosen engine, beside the page image. Nothing
 *  changes until the user applies the readings, and nothing is saved by it.
 *  The editor keeps the panel mounted while the text is shown instead, so a run
 *  goes on and its readings stay. */
export function BookOcrPanel({
  ocr,
  pages,
  currentPageIndex,
  onPageChange,
  statusPages,
  cropContextOf,
  onApply,
  onProgress,
  onHighlight,
  onLineHover,
}: BookOcrPanelProps) {
  const t = useTranslations('Ocr')
  const tb = useTranslations('Ocr.book')
  const [spec, setSpec] = useState<string | null>(null)
  const [needle, setNeedle] = useState('')
  const [includeWorked, setIncludeWorked] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(true)
  const [outcomes, setOutcomes] = useState<Outcome[]>([])
  const [running, setRunning] = useState<{ done: number; total: number; page: number; minutes: number | null } | null>(null)
  const [stopped, setStopped] = useState(false)
  /** The user's own ticks. One holds only for the page as it was at the time. */
  const [ticks, setTicks] = useState<ReadonlyMap<number, { include: boolean; source: TEIPage }>>(new Map())
  const cancelled = useRef(false)
  // The text can be edited during a run, so the run looks at the pages of now.
  const pagesRef = useRef(pages)
  pagesRef.current = pages
  const currentItem = useRef<HTMLLIElement>(null)

  const shownSpec = spec ?? (pages.length ? formatPages(pages.map((_, i) => i + 1)) : '')
  const chosen = useMemo(() => parsePages(shownSpec, pages.length), [shownSpec, pages.length])
  const worked = useMemo(
    () => new Set((chosen ?? []).filter((n) => statusPages.has(n - 1) || hasTypedLines(pages[n - 1]))),
    [chosen, pages, statusPages],
  )
  const targets = (chosen ?? []).filter((n) => includeWorked || !worked.has(n))
  const found = useMemo(() => pagesWithText(pages, needle), [pages, needle])

  const isEdited = (o: Outcome) => pages[o.page - 1] !== o.source
  // An applied page leaves the list, and comes back when the replacement is undone.
  const listed = withoutFurniture(outcomes.filter((o) => !(o.applied && isEdited(o)))).sort((a, b) => a.page - b.page)
  const isLossy = (o: Outcome) => o.notes.some((n) => n.key === 'lost')
  // Left out until the user ticks it: a page that would lose long lines or later edits.
  const isIncluded = (o: Outcome) => {
    if (!o.reading) return false
    const tick = ticks.get(o.page)
    return tick && tick.source === pages[o.page - 1] ? tick.include : !isLossy(o) && !isEdited(o)
  }
  const readable = listed.filter((o) => o.reading)
  const included = readable.filter(isIncluded)
  const lossyOut = readable.filter((o) => isLossy(o) && !isIncluded(o)).length
  const toCheck = listed.filter((o) => o.error || o.notes.length > 0 || isEdited(o)).length
  const busy = running !== null
  // Pages this engine has read already are not read again until all are.
  const read = new Set(outcomes.flatMap((o) => (o.reading && o.engineId === ocr.engineId ? [o.page] : [])))
  const unread = targets.filter((n) => !read.has(n))
  const resuming = unread.length > 0 && unread.length < targets.length

  const current = listed.find((o) => o.page === currentPageIndex + 1)
  const currentReading = current?.reading
  const currentPage = pages[currentPageIndex]
  const rows = useMemo(
    () => (currentReading && currentPage ? compareLines(currentPage, currentReading.detections.map((d) => d.text)) : []),
    [currentReading, currentPage],
  )
  const lostNote = current?.notes.find((n) => n.key === 'lost')
  const lostZones = lostNote && 'zoneIds' in lostNote ? lostNote.zoneIds : NO_ZONES

  useEffect(() => {
    onHighlight(lostZones)
    return () => onHighlight(NO_ZONES)
  }, [lostZones, onHighlight])

  useEffect(() => {
    currentItem.current?.scrollIntoView?.({ block: 'nearest' })
  }, [currentPageIndex])

  const cancelRef = useRef(ocr.cancel)
  cancelRef.current = ocr.cancel
  useEffect(() => {
    onProgress(running ? `${running.done} / ${running.total}` : null)
  }, [running, onProgress])
  useEffect(
    () => () => {
      // Another document was opened: its pages must not get these readings.
      if (!cancelled.current) cancelRef.current()
      cancelled.current = true
      onProgress(null)
    },
    [onProgress],
  )

  const handleRun = async () => {
    cancelled.current = false
    const queue = resuming ? unread : targets
    const queued = new Set(queue)
    const before = targets.length - queue.length
    const total = targets.length
    const engineId = ocr.engineId
    const started = Date.now()
    setOutcomes((prev) => prev.filter((o) => !queued.has(o.page)))
    setTicks((prev) => new Map([...prev].filter(([page]) => !queued.has(page))))
    setStopped(false)
    setSettingsOpen(false)
    let failures = 0
    for (const [done, page] of queue.entries()) {
      if (cancelled.current) break
      // Two pages in, the pace is a fair guess (the first one also loads the model).
      const minutes = done < 2 ? null : Math.ceil(((Date.now() - started) / done / 60_000) * (queue.length - done))
      setRunning({ done: before + done, total, page, minutes })
      const source = pagesRef.current[page - 1]
      const base = { page, engineId, source }
      let outcome: Outcome
      const ctx = cropContextOf(source)
      if (!ctx) {
        outcome = { ...base, notes: [], error: t('noImage') }
      } else {
        try {
          const result = await ocr.recognizePage(ctx)
          if (cancelled.current) break
          const { usable, notes } = judgeReading(source, result)
          outcome = {
            ...base,
            notes,
            ...(usable ? { reading: { pageIndex: page - 1, detections: result.detections } } : {}),
          }
          failures = 0
        } catch (e) {
          if (cancelled.current) break
          outcome = { ...base, notes: [], error: ocr.describeError(e) }
          failures += 1
        }
      }
      setOutcomes((prev) => [...prev, outcome])
      if (failures >= MAX_FAILURES) {
        setStopped(true)
        break
      }
    }
    if (!cancelled.current) ocr.cancel() // back to idle, so a failed page does not show up in the page dialog
    setRunning(null)
  }

  const handleStop = () => {
    cancelled.current = true
    ocr.cancel()
  }

  const handleClear = () => {
    setOutcomes([])
    setTicks(new Map())
    setStopped(false)
    setSettingsOpen(true)
  }

  const handleApply = () => {
    const applied = new Set(included.map((o) => o.page))
    // As they were just before, so that an undo brings the pages back to the list.
    setOutcomes((prev) =>
      prev.map((o) => (applied.has(o.page) ? { ...o, applied: true, source: pages[o.page - 1] } : o)),
    )
    onApply(included.flatMap((o) => (o.reading ? [o.reading] : [])))
  }

  const noteText = (n: PageNote) => {
    if (n.key === 'missed') return tb('notes.missed', { count: n.lines.length, lines: n.lines.join(' / ') })
    if (n.key === 'lost') return tb('notes.lost', { count: n.lines.length })
    if (n.key === 'unplaced') return tb('notes.unplaced', { count: n.count })
    if (n.key === 'length') return tb('notes.length', { before: n.before, after: n.after })
    return tb(`notes.${n.key}`)
  }

  return (
    <div className="flex flex-col h-full min-h-0 bg-[var(--ds-bg)]" data-testid="book-ocr-panel">
      <div className="flex-1 min-h-0 overflow-y-auto p-4 flex flex-col gap-4">
        <p className="text-xs text-[var(--ds-fg-muted)]">{tb('description')}</p>

        <details
          open={settingsOpen}
          onToggle={(e) => setSettingsOpen(e.currentTarget.open)}
          className="border border-[var(--ds-border)] rounded p-3"
        >
          <summary className="text-sm font-medium text-[var(--ds-fg)] cursor-pointer">{tb('settings')}</summary>
          <div className="flex flex-col gap-4 pt-3">
            <OcrEngineSelect engines={ocr.engines} engineId={ocr.engineId} onChange={ocr.setEngineId} disabled={busy} />
            <fieldset className="flex flex-col gap-2 min-w-0" disabled={busy}>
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
                  className="flex-1 min-w-0 p-2 text-sm border rounded dark:bg-[var(--ds-surface-2)] dark:border-[var(--ds-border)] dark:text-white"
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
          </div>
        </details>

        <div className="flex flex-wrap items-center gap-3">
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
              className={buttonClass(listed.length ? 'secondary' : 'primary', 'md', 'gap-2')}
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
          <progress className="w-full accent-blue-600" aria-label={tb('title')} value={running.done} max={running.total} />
        )}

        {listed.length > 0 && (
          <div className="flex flex-col gap-2" data-testid="book-ocr-results">
            {stopped && <p className="text-sm text-red-600 dark:text-red-400">{tb('stopped')}</p>}
            <p className="text-sm text-[var(--ds-fg)]">{tb('summary', { read: readable.length, check: toCheck })}</p>
            {lossyOut > 0 && (
              <p className="text-sm text-[var(--ds-fg)]" data-testid="book-ocr-left-out">
                {tb('leftOut', { count: lossyOut })}
              </p>
            )}
            <ul className="flex flex-col border border-[var(--ds-border)] rounded divide-y divide-[var(--ds-border)]">
              {listed.map((o) => {
                const isCurrent = o === current
                const notes = [
                  ...(o.error ? [o.error] : o.notes.map(noteText)),
                  ...(isEdited(o) ? [tb('notes.edited')] : []),
                ]
                return (
                  <li
                    key={o.page}
                    ref={isCurrent ? currentItem : undefined}
                    data-testid={`book-ocr-page-${o.page}`}
                    className={isCurrent ? 'bg-[var(--ds-surface-2)]' : undefined}
                  >
                    <div className="flex items-start gap-2 px-3 py-2">
                      <input
                        type="checkbox"
                        className="mt-1 shrink-0"
                        aria-label={tb('include', { page: o.page })}
                        checked={isIncluded(o)}
                        disabled={!o.reading}
                        onChange={(e) => {
                          const tick = { include: e.target.checked, source: pages[o.page - 1] }
                          setTicks((prev) => new Map(prev).set(o.page, tick))
                        }}
                      />
                      <button
                        type="button"
                        aria-expanded={isCurrent}
                        onClick={() => onPageChange(o.page - 1)}
                        className="flex-1 min-w-0 text-left text-sm cursor-pointer"
                      >
                        <span className="font-medium text-[var(--ds-fg)] underline">{tb('page', { page: o.page })}</span>
                        {!isIncluded(o) && <span className="text-[var(--ds-fg-muted)]"> {tb('kept')}</span>}
                        {notes.map((n, i) => (
                          <span key={i} className="block text-amber-700 dark:text-amber-400">
                            {n}
                          </span>
                        ))}
                      </button>
                    </div>
                    {isCurrent && o.reading && (
                      <div className="px-3 pb-3" data-testid="book-ocr-compare">
                        <table className="w-full table-fixed text-sm border-collapse">
                          <thead>
                            <tr className="text-left text-xs text-[var(--ds-fg-muted)]">
                              <th className="p-1 font-medium">{tb('now')}</th>
                              <th className="p-1 font-medium">{tb('reading')}</th>
                            </tr>
                          </thead>
                          <tbody>
                            {rows.map((row, i) => (
                              <tr
                                key={i}
                                className={`border-t border-[var(--ds-border)] align-top ${
                                  row.lost ? 'bg-red-100 dark:bg-red-950' : ''
                                }`}
                                onMouseEnter={() => onLineHover(row.now[0]?.corresp ?? null)}
                                onMouseLeave={() => onLineHover(null)}
                              >
                                <td className="p-1 break-all">
                                  <Lines lines={row.now} />
                                </td>
                                <td className="p-1 break-all">
                                  {row.reading.length ? (
                                    <Lines lines={row.reading} />
                                  ) : (
                                    <span className={row.lost ? 'text-red-700 dark:text-red-300' : 'text-[var(--ds-fg-muted)]'}>
                                      {tb('none')}
                                    </span>
                                  )}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </li>
                )
              })}
            </ul>
          </div>
        )}
      </div>

      {listed.length > 0 && (
        <div className="flex flex-wrap justify-end gap-2 p-3 border-t border-[var(--ds-border)]">
          <button type="button" onClick={handleClear} disabled={busy} className={buttonClass('secondary', 'md')}>
            {tb('clear')}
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
      )}
    </div>
  )
}

/** Lines with the characters that the other side does not have marked. */
function Lines({ lines }: { lines: ComparedLine[] }) {
  return lines.map((l, i) => (
    <div key={i} className="text-[var(--ds-fg)]">
      {l.parts.map((p, k) =>
        p.same ? (
          <span key={k}>{p.text}</span>
        ) : (
          <mark key={k} className="bg-amber-200 dark:bg-amber-800 text-inherit">
            {p.text}
          </mark>
        ),
      )}
    </div>
  ))
}
