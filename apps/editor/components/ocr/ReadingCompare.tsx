import { useId, type ReactNode } from 'react'
import { useTranslations } from 'use-intl'
import type { ComparedLine, ComparedRow } from '@/lib/ocr/batch'

interface ReadingCompareProps {
  rows: ComparedRow[]
  /** The rows where the present text stays; the reading is used in the others. */
  kept: ReadonlySet<number>
  onKeptChange: (kept: ReadonlySet<number>) => void
  onLineHover: (corresp: string | null) => void
}

/** The present text of a page beside a new reading of it, with a choice of one of
 *  them on every row. */
export function ReadingCompare({ rows, kept, onKeptChange, onLineHover }: ReadingCompareProps) {
  const tb = useTranslations('Ocr.book')
  const id = useId()
  const choose = (row: number, keep: boolean) => {
    const next = new Set(kept)
    if (keep) next.add(row)
    else next.delete(row)
    onKeptChange(next)
  }
  const heading = (text: string, all: () => void) => (
    <th className="p-1 font-medium">
      {text}{' '}
      <button type="button" onClick={all} aria-label={`${text}: ${tb('useAll')}`} className="underline font-normal cursor-pointer">
        {tb('useAll')}
      </button>
    </th>
  )
  return (
    <>
      <p className="pb-2 text-xs text-[var(--ds-fg-muted)]">{tb('pickNote')}</p>
      <table className="w-full table-fixed text-sm border-collapse">
        <thead>
          <tr className="text-left text-xs text-[var(--ds-fg-muted)]">
            {heading(tb('now'), () => onKeptChange(new Set(rows.keys())))}
            {heading(tb('reading'), () => onKeptChange(new Set()))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) => {
            const keep = kept.has(i)
            const losing = row.lost && !keep
            const side = (now: boolean, content: ReactNode) => (
              <td className={`p-0 break-all ${now === keep && !losing ? 'bg-blue-50 dark:bg-blue-950' : ''}`}>
                <label className="flex items-start gap-1.5 p-1 cursor-pointer">
                  <input
                    type="radio"
                    name={`${id}-${i}`}
                    className="mt-1 shrink-0"
                    aria-label={tb(now ? 'useNow' : 'useReading')}
                    checked={now === keep}
                    onChange={() => choose(i, now)}
                  />
                  <span className="min-w-0">{content}</span>
                </label>
              </td>
            )
            const none = (
              <span className={losing ? 'text-red-700 dark:text-red-300' : 'text-[var(--ds-fg-muted)]'}>{tb('none')}</span>
            )
            return (
              <tr
                key={i}
                className={`border-t border-[var(--ds-border)] align-top ${losing ? 'bg-red-100 dark:bg-red-950' : ''}`}
                onMouseEnter={() => onLineHover(row.now[0]?.corresp ?? null)}
                onMouseLeave={() => onLineHover(null)}
              >
                {side(true, row.now.length ? <Lines lines={row.now} /> : none)}
                {side(false, row.reading.length ? <Lines lines={row.reading} /> : none)}
              </tr>
            )
          })}
        </tbody>
      </table>
    </>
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
