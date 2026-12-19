import { useTranslations } from 'use-intl'
import type { ComparedLine, ComparedRow } from '@/lib/ocr/batch'

interface ReadingCompareProps {
  rows: ComparedRow[]
  onLineHover: (corresp: string | null) => void
}

/** The present text of a page beside a new reading of it. */
export function ReadingCompare({ rows, onLineHover }: ReadingCompareProps) {
  const tb = useTranslations('Ocr.book')
  return (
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
