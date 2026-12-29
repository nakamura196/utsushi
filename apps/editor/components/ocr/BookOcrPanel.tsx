import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslations } from 'use-intl'
import { buttonClass } from '@nakamura196/react-ui'
import { Loader2, ScanText } from 'lucide-react'
import { ConfirmButton } from '@/components/ui/ConfirmButton'
import { OcrEngineSelect } from './OcrEngineSelect'
import { OcrLayoutOptions } from './OcrLayoutOptions'
import { ReadingCompare } from './ReadingCompare'
import type { UseOcr } from '@/lib/ocr/useOcr'
import type { CropContext } from '@/lib/ocr/crop'
import type { OcrDetection } from '@/lib/ocr/types'
import { hasTypedLines } from '@/lib/ocr/apply'
import {
  compareLines,
  formatPages,
  judgeReading,
  needsConsent,
  pagesWithText,
  parsePages,
  pickLines,
  withoutFurniture,
  type PageNote,
  type PickedLine,
} from '@/lib/ocr/batch'
import { dropReadings, keepReadings, keptReadings } from '@/lib/ocr/kept-readings'
import type { TEIPage, TEIZone } from '@tei-iiif-editor/shared-types'

/** Return valid zones of a page in reading order (following `lines[].corresp` when present). */
function orderedZonesOf(page: TEIPage): TEIZone[] {
  const valid = (z: TEIZone | undefined): z is TEIZone =>
    !!z && z.lrx > z.ulx && z.lry > z.uly
  const byId = new Map(page.zones.map((z) => [z.id, z]))
  const fromLines: TEIZone[] = []
  const seen = new Set<string>()
  for (const line of page.lines) {
    const id = line.corresp?.replace(/^#/, '')
    if (!id || seen.has(id)) continue
    const z = byId.get(id)
    if (valid(z)) {
      seen.add(id)
      fromLines.push(z)
    }
  }
  return fromLines.length > 0 ? fromLines : page.zones.filter(valid)
}

/** Failures in a row after which the run stops: the OCR app was probably closed. */
const MAX_FAILURES = 3

export interface PageReading {
  pageIndex: number
  detections: OcrDetection[]
  /** Set when some lines of the page are to stay. */
  picked?: PickedLine[]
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

/** What the user chose line by line on a page. */
interface Choice {
  reading: PageReading
  source: TEIPage
  /** The rows of the comparison where the present text stays. */
  kept: ReadonlySet<number>
  picked: PickedLine[]
  /** The long lines that would still be lost. */
  lost: { lines: string[]; zoneIds: string[] }
}

interface BookOcrPanelProps {
  ocr: UseOcr
  /** Names the document in this browser, where its readings are kept. */
  bookKey: string
  pages: TEIPage[]
  /** The page shown beside the panel; its reading is the one compared. */
  currentPageIndex: number
  onPageChange: (pageIndex: number) => void
  /** Pages (from 0) someone has set a status on. They are read, but not replaced unless asked for. */
  statusPages: ReadonlySet<number>
  cropContextOf: (page: TEIPage) => CropContext | null
  /** Replace the pages with their readings, as one edit. */
  onApply: (readings: PageReading[]) => void
  /** "2 / 5" while reading, null otherwise. */
  onProgress: (progress: string | null) => void
  /** Whether there are readings that closing the document would throw away. */
  onHasReadings: (has: boolean) => void
  /** Zones of the current page whose lines the reading would lose. */
  onHighlight: (zoneIds: string[]) => void
  onLineHover: (corresp: string | null) => void
}

const NO_ZONES: string[] = []
const NO_ROWS: ReadonlySet<number> = new Set()

/** Re-read many pages with the chosen engine, beside the page image. Nothing
 *  changes until the user applies the readings, and nothing is saved to the file by it.
 *  The readings are kept in the browser, so a crash or a closed tab does not lose them.
 *  The editor keeps the panel mounted while the text is shown instead, so a run
 *  goes on and its readings stay. */
export function BookOcrPanel({
  ocr,
  bookKey,
  pages,
  currentPageIndex,
  onPageChange,
  statusPages,
  cropContextOf,
  onApply,
  onProgress,
  onHasReadings,
  onHighlight,
  onLineHover,
}: BookOcrPanelProps) {
  const t = useTranslations('Ocr')
  const tb = useTranslations('Ocr.book')
  const [spec, setSpec] = useState<string | null>(null)
  const [needle, setNeedle] = useState('')
  const [settingsOpen, setSettingsOpen] = useState(true)
  const [useExistingZones, setUseExistingZones] = useState(false)
  const [outcomes, setOutcomes] = useState<Outcome[]>(() =>
    keptReadings(bookKey, pages).map(({ page, engineId, detections, notes }) => ({
      page,
      engineId,
      source: pages[page - 1],
      reading: { pageIndex: page - 1, detections },
      notes,
    })),
  )
  /** How many readings were found in the browser when the document was opened. */
  const [restored, setRestored] = useState(outcomes.length)
  const [kept, setKept] = useState(true)
  const [running, setRunning] = useState<{ done: number; total: number; page: number; minutes: number | null } | null>(null)
  const [stopped, setStopped] = useState(false)
  /** Milliseconds a page took in the last run. */
  const [pace, setPace] = useState<number | null>(null)
  /** The user's own ticks. One holds only for the page as it was at the time. */
  const [ticks, setTicks] = useState<ReadonlyMap<number, { include: boolean; source: TEIPage }>>(new Map())
  const [choices, setChoices] = useState<ReadonlyMap<number, Choice>>(new Map())
  const cancelled = useRef(false)
  // The text can be edited during a run, so the run looks at the pages of now.
  const pagesRef = useRef(pages)
  pagesRef.current = pages
  const currentItem = useRef<HTMLLIElement>(null)

  const shownSpec = spec ?? (pages.length ? formatPages(pages.map((_, i) => i + 1)) : '')
  const chosen = useMemo(() => parsePages(shownSpec, pages.length), [shownSpec, pages.length])
  // Every page asked for is read. Skipping some looked like pages had gone missing (017-01: 111 of 141).
  const targets = chosen ?? []
  /** Someone has worked on the page: its text stays unless the user ticks it. */
  const isWorked = (page: number) => statusPages.has(page - 1) || hasTypedLines(pages[page - 1])
  const found = useMemo(() => pagesWithText(pages, needle), [pages, needle])

  const isEdited = (o: Outcome) => pages[o.page - 1] !== o.source
  // An applied page leaves the list, and comes back when the replacement is undone.
  const listed = withoutFurniture(outcomes.filter((o) => !(o.applied && isEdited(o)))).sort((a, b) => a.page - b.page)
  // Like a tick, a choice holds only for the page and the reading it was made on.
  const choiceOf = (o: Outcome) => {
    const c = choices.get(o.page)
    return c && c.reading === o.reading && c.source === pages[o.page - 1] ? c : undefined
  }
  const notesOf = (o: Outcome) => {
    const lost = choiceOf(o)?.lost
    if (!lost) return o.notes
    return o.notes.flatMap((n): PageNote[] => (n.key !== 'lost' ? [n] : lost.lines.length ? [{ ...n, ...lost }] : []))
  }
  const isHeld = (o: Outcome) => needsConsent(notesOf(o))
  // Left out until the user ticks it: a page that would lose text, regions or later edits, a blank leaf, or one
  // that someone has worked on.
  const isIncluded = (o: Outcome) => {
    if (!o.reading) return false
    const tick = ticks.get(o.page)
    return tick && tick.source === pages[o.page - 1] ? tick.include : !isHeld(o) && !isEdited(o) && !isWorked(o.page)
  }
  const readable = listed.filter((o) => o.reading)
  const included = readable.filter(isIncluded)
  const heldOut = readable.filter((o) => isHeld(o) && !isIncluded(o)).length
  /** Left out only because someone has worked on them. */
  const workedOut = readable.filter((o) => isWorked(o.page) && !isHeld(o) && !isEdited(o) && !isIncluded(o))
  const toCheck = listed.filter((o) => o.error || notesOf(o).length > 0 || isEdited(o)).length
  const busy = running !== null
  // The page panel or a single line is using the engine.
  const otherBusy = !busy && (ocr.status === 'initializing' || ocr.status === 'running')
  const runEngineKey = useExistingZones ? `${ocr.engineId}:zones` : ocr.engineId
  // Pages this engine has read already are not read again until all are.
  const read = new Set(outcomes.flatMap((o) => (o.reading && o.engineId === runEngineKey ? [o.page] : [])))
  const unread = targets.filter((n) => !read.has(n))
  const resuming = unread.length > 0 && unread.length < targets.length
  // Reading them again takes as long as the first time, so a press of the button asks first.
  const allRead = targets.length > 0 && unread.length === 0
  const rereadMinutes = pace && Math.ceil((pace * targets.length) / 60_000)

  const current = listed.find((o) => o.page === currentPageIndex + 1)
  const currentReading = current?.reading
  const currentPage = pages[currentPageIndex]
  const rows = useMemo(
    () => (currentReading && currentPage ? compareLines(currentPage, currentReading.detections.map((d) => d.text)) : []),
    [currentReading, currentPage],
  )
  const lostNote = current && notesOf(current).find((n) => n.key === 'lost')
  const lostZones = lostNote && 'zoneIds' in lostNote ? lostNote.zoneIds : NO_ZONES

  const handleKept = (page: number, reading: PageReading, kept: ReadonlySet<number>) => {
    const source = pages[page - 1]
    const lost = rows.flatMap((r, i) => (r.lost && !kept.has(i) ? r.now : []))
    const choice: Choice = {
      reading,
      source,
      kept,
      picked: pickLines(rows, kept, source.lines.length, reading.detections.length),
      lost: {
        lines: lost.map((l) => l.parts.map((p) => p.text).join('')),
        zoneIds: lost.flatMap((l) => (l.corresp ? [l.corresp.replace(/^#/, '')] : [])),
      },
    }
    setChoices((prev) => new Map(prev).set(page, choice))
  }

  useEffect(() => {
    onHighlight(lostZones)
    return () => onHighlight(NO_ZONES)
  }, [lostZones, onHighlight])

  useEffect(() => {
    const readings = outcomes.flatMap((o) => (o.reading ? [{ ...o, detections: o.reading.detections }] : []))
    if (readings.length) setKept(keepReadings(bookKey, readings))
  }, [outcomes, bookKey])

  // Kept readings come back. What the user ticked or chose line by line does not.
  const hasReadings = busy || (readable.length > 0 && (!kept || ticks.size > 0 || choices.size > 0))
  useEffect(() => {
    onHasReadings(hasReadings)
    return () => onHasReadings(false)
  }, [hasReadings, onHasReadings])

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
    const before = targets.length - queue.length
    const total = targets.length
    const engineId = runEngineKey
    const reuseZones = useExistingZones
    const started = Date.now()
    setStopped(false)
    setRestored(0)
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
          const existingZones = reuseZones ? orderedZonesOf(source) : []
          const result =
            existingZones.length > 0
              ? await ocr.recognizeZones(existingZones, ctx)
              : await ocr.recognizePage(ctx)
          if (cancelled.current) break
          const { usable, notes } = judgeReading(source, result, pagesRef.current)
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
      // An earlier reading gives way only to a new one, so stopping or failing loses nothing.
      setOutcomes((prev) =>
        !outcome.reading && prev.some((o) => o.page === page && o.reading && !o.applied)
          ? prev
          : [...prev.filter((o) => o.page !== page), outcome],
      )
      if (outcome.reading) setTicks((prev) => new Map([...prev].filter(([p]) => p !== page)))
      setPace((Date.now() - started) / (done + 1))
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
    dropReadings(bookKey)
    setRestored(0)
    setKept(true)
    setOutcomes([])
    setTicks(new Map())
    setChoices(new Map())
    setStopped(false)
    setSettingsOpen(true)
  }

  const handleApply = () => {
    const applied = new Set(included.map((o) => o.page))
    // As they were just before, so that an undo brings the pages back to the list.
    setOutcomes((prev) =>
      prev.map((o) => (applied.has(o.page) ? { ...o, applied: true, source: pages[o.page - 1] } : o)),
    )
    onApply(
      included.flatMap((o) => {
        if (!o.reading) return []
        const choice = choiceOf(o)
        return [choice?.kept.size ? { ...o.reading, picked: choice.picked } : o.reading]
      }),
    )
  }

  const noteText = (n: PageNote) => {
    if (n.key === 'missed') return tb('notes.missed', { count: n.lines.length, lines: n.lines.join(' / ') })
    if (n.key === 'lost') return tb('notes.lost', { count: n.lines.length })
    if (n.key === 'unplaced' || n.key === 'unframed') return tb(`notes.${n.key}`, { count: n.count })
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
            <OcrLayoutOptions ocr={ocr} disabled={busy} />
            <label className="flex items-start gap-2 text-sm text-[var(--ds-fg)] cursor-pointer">
              <input
                type="checkbox"
                checked={useExistingZones}
                onChange={(e) => setUseExistingZones(e.target.checked)}
                disabled={busy}
                data-testid="book-ocr-use-existing-zones"
                className="mt-1 shrink-0"
              />
              <span>
                <span className="font-medium">{tb('useExistingZones')}</span>
                <span className="block text-xs text-[var(--ds-fg-muted)]">{tb('useExistingZonesNote')}</span>
              </span>
            </label>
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
              <p className="text-xs text-[var(--ds-fg-muted)]" data-testid="book-ocr-targets">
                {chosen
                  ? tb('targets', { count: targets.length, worked: targets.filter(isWorked).length })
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
          ) : allRead ? (
            <ConfirmButton
              question={
                rereadMinutes ? tb('rereadAskTime', { count: targets.length, minutes: rereadMinutes }) : tb('rereadAsk', { count: targets.length })
              }
              confirmLabel={tb('reread')}
              cancelLabel={tb('no')}
              onConfirm={handleRun}
              disabled={otherBusy}
              testId="book-ocr-reread"
            >
              <ScanText className="w-4 h-4" />
              {tb('rereadOpen')}
            </ConfirmButton>
          ) : (
            <button
              type="button"
              onClick={handleRun}
              disabled={!targets.length || otherBusy}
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
            {restored > 0 && (
              <p className="text-sm text-[var(--ds-fg)]" data-testid="book-ocr-restored">
                {tb('restored', { count: restored })}
              </p>
            )}
            {!kept && <p className="text-sm text-red-600 dark:text-red-400">{tb('notKept')}</p>}
            <p className="text-sm text-[var(--ds-fg)]">{tb('summary', { read: readable.length, check: toCheck })}</p>
            {heldOut > 0 && (
              <p className="text-sm text-[var(--ds-fg)]" data-testid="book-ocr-left-out">
                {tb('leftOut', { count: heldOut })}
              </p>
            )}
            {workedOut.length > 0 && (
              <div className="text-sm text-[var(--ds-fg)]" data-testid="book-ocr-worked">
                <p>{tb('workedOut', { count: workedOut.length })}</p>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    setTicks((prev) => {
                      const next = new Map(prev)
                      for (const o of workedOut) next.set(o.page, { include: true, source: pages[o.page - 1] })
                      return next
                    })
                  }
                  className="underline cursor-pointer disabled:opacity-50"
                >
                  {tb('includeAllWorked')}
                </button>
              </div>
            )}
            <ul className="flex flex-col border border-[var(--ds-border)] rounded divide-y divide-[var(--ds-border)]">
              {listed.map((o) => {
                const isCurrent = o === current
                const notes = [
                  ...(o.error ? [o.error] : notesOf(o).map(noteText)),
                  ...(isEdited(o) ? [tb('notes.edited')] : []),
                  ...(o.reading && isWorked(o.page) ? [tb('notes.worked')] : []),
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
                        <ReadingCompare
                          rows={rows}
                          kept={choiceOf(o)?.kept ?? NO_ROWS}
                          onKeptChange={(kept) => o.reading && handleKept(o.page, o.reading, kept)}
                          onLineHover={onLineHover}
                        />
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
          <ConfirmButton
            question={tb('clearAsk', { count: readable.length })}
            confirmLabel={tb('clear')}
            cancelLabel={tb('no')}
            onConfirm={handleClear}
            disabled={busy}
            testId="book-ocr-clear"
          >
            {tb('clear')}
          </ConfirmButton>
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
