// The book list as a CSV file (docs/plans/workflow-status.md, (e)). Pure: the screens pass in what they show.
//
// UTF-8 with a byte order mark (Excel then reads Japanese correctly), RFC 4180 quoting, CRLF line ends.
// Header names are fixed English, so a project's own spreadsheet formulas do not depend on the screen language.

import type { BooksIndexEntry } from '@/lib/ocr-books'

export const CSV_BOM = '﻿'

/** One field: quoted when it holds a comma, a quote or a line break; quotes doubled. */
export function csvField(value: string | number | null | undefined): string {
  let text = value === null || value === undefined ? '' : String(value)
  // A cell that starts like a formula would be run by a spreadsheet. Plain numbers are left alone.
  if (/^[=+\-@\t\r]/.test(text) && !/^-?\d+(\.\d+)?$/.test(text)) text = `'${text}`
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
}

/** Rows to text: fields joined by commas, rows by CRLF, a CRLF at the end, the BOM at the start. */
export function toCsv(rows: ReadonlyArray<ReadonlyArray<string | number | null | undefined>>): string {
  return CSV_BOM + rows.map((row) => row.map(csvField).join(',') + '\r\n').join('')
}

/** An ISO time in UTC without milliseconds ("2026-12-20T02:10:00Z"); text that is not a time is kept as it is. */
export function isoUtc(value: string | undefined): string {
  if (!value) return ''
  const ms = Date.parse(value)
  if (Number.isNaN(ms)) return value
  return new Date(ms).toISOString().replace(/\.\d{3}Z$/, 'Z')
}

/** `<repo>-books-YYYYMMDD.csv`, the date in local time. */
export function csvFileName(repo: string, now: Date): string {
  const p = (n: number) => String(n).padStart(2, '0')
  return `${repo}-books-${now.getFullYear()}${p(now.getMonth() + 1)}${p(now.getDate())}.csv`
}

const OCR_BOOKS_CSV_HEAD = ['id', 'file', 'title', 'pages', 'status', 'status_label', 'status_changed_by', 'status_changed_at'] as const

/**
 * The header of the OCR books CSV: the fixed columns, then `<id>_by` and `<id>_at` for each status of the list
 * (who set it last, and when: the credit), then the editor link. Ids, not labels, so a rename does not break a sheet.
 */
export function ocrBooksCsvHeader(statusIds: readonly string[]): string[] {
  return [...OCR_BOOKS_CSV_HEAD, ...statusIds.flatMap((id) => [`${id}_by`, `${id}_at`]), 'editor_url']
}

export const GENETIC_PAGES_CSV_HEADER = ['book', 'page_file', 'status', 'status_label', 'status_changed_by', 'status_changed_at', 'editor_url'] as const

/** OCR layout: one row per book, in the order given (as filtered and sorted on screen). */
export function ocrBooksCsv(
  rows: ReadonlyArray<readonly [string, BooksIndexEntry]>,
  options: {
    statusLabel: (id: string | null | undefined) => string
    editorUrl: (file: string) => string
    /** Ids of the repository's status list, in order; each gets `<id>_by` and `<id>_at` columns. */
    statusIds?: readonly string[]
  },
): string {
  const ids = options.statusIds ?? []
  return toCsv([
    ocrBooksCsvHeader(ids),
    ...rows.map(([name, e]) => [
      name,
      e.file,
      e.title,
      e.pages,
      e.status ?? '',
      options.statusLabel(e.status),
      e.statusBy ?? '',
      isoUtc(e.statusAt),
      ...ids.flatMap((id) => [e.stages?.[id]?.by ?? '', isoUtc(e.stages?.[id]?.at)]),
      options.editorUrl(e.file),
    ]),
  ])
}

export interface GeneticPageRow {
  book: string
  /** Repository path of the page file. */
  path: string
  /** Status as set in the file (null = not set; with the default list, as shown on screen). */
  status: string | null
  by?: string
  at?: string
}

/** Genetic layout: one row per page. */
export function geneticPagesCsv(
  rows: ReadonlyArray<GeneticPageRow>,
  options: { statusLabel: (id: string | null | undefined) => string; editorUrl: (path: string) => string },
): string {
  return toCsv([
    GENETIC_PAGES_CSV_HEADER,
    ...rows.map((r) => [r.book, r.path, r.status ?? '', options.statusLabel(r.status), r.by ?? '', isoUtc(r.at), options.editorUrl(r.path)]),
  ])
}

/** Hand the text to the browser as a file download. */
export function downloadCsv(text: string, fileName: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }))
  const a = document.createElement('a')
  a.href = url
  a.download = fileName
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
