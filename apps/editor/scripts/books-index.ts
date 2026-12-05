// Build the books index for a repository where one TEI file is one book (docs/plans/ocr-books.md).
//
// Run on a local checkout of the data repository (not in GitHub Actions):
//   node apps/editor/scripts/books-index.ts <checkout>            write <checkout>/<index>
//   node apps/editor/scripts/books-index.ts <checkout> --check    only report whether the index is up to date
// Options: --dir <folder> --index <file> override .tei-editor.json ("books": {"layout": "file-per-book", ...}).
//          --folder <sub> reads <sub>/.tei-editor.json instead of the root one; "dir" and "index" (from the file or
//          the options) are then relative to <sub>, as the editor reads them (docs/plans/editor-modes.md,
//          "Per-folder configuration"). The index lists repository paths either way.
//
// Run it again whenever book files are changed outside the editor (bulk OCR pull requests etc.), and commit
// the index. It reads `revisionDesc/@status` and the whole history of status changes from each file (the index
// carries the latest change per status as `stages`, version 2) and never writes into the book files.

import { execFileSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import {
  BOOKS_INDEX_VERSION,
  BooksIndexError,
  bookFilePath,
  bookIndexEntry,
  bookNameOf,
  serializeBooksIndex,
  type BooksIndex,
  type BooksIndexEntry,
} from '../lib/ocr-books.ts'

interface Options {
  checkout: string
  dir?: string
  index?: string
  folder: string
  check: boolean
}

function usage(message?: string): never {
  if (message) console.error(message)
  console.error('Usage: node apps/editor/scripts/books-index.ts <checkout> [--check] [--folder <sub>] [--dir <folder>] [--index <file>]')
  process.exit(2)
}

function parseArgs(argv: string[]): Options {
  const opts: Partial<Options> = { check: false, folder: '' }
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (a === '--check') opts.check = true
    else if (a === '--dir') opts.dir = argv[++i] ?? usage('--dir needs a value')
    else if (a === '--index') opts.index = argv[++i] ?? usage('--index needs a value')
    else if (a === '--folder') opts.folder = (argv[++i] ?? usage('--folder needs a value')).replace(/^\/+|\/+$/g, '')
    else if (a.startsWith('--')) usage(`Unknown option ${a}`)
    else if (!opts.checkout) opts.checkout = a
    else usage(`Unexpected argument ${a}`)
  }
  if (!opts.checkout) usage()
  return opts as Options
}

/** dir and index from .tei-editor.json, unless given on the command line. */
function resolveLayout(opts: Options): { dir: string; index: string } {
  const configPath = path.join(opts.checkout, opts.folder, '.tei-editor.json')
  let books: Record<string, unknown> | undefined
  if (existsSync(configPath)) {
    const config = JSON.parse(readFileSync(configPath, 'utf8')) as Record<string, unknown>
    if (typeof config.books === 'object' && config.books !== null) books = config.books as Record<string, unknown>
    if (books && books.layout !== 'file-per-book') {
      usage(`.tei-editor.json has "books" with layout ${JSON.stringify(books.layout)}; this script is for "file-per-book"`)
    }
  }
  const dir = opts.dir ?? (typeof books?.dir === 'string' ? books.dir : undefined)
  const index = opts.index ?? (typeof books?.index === 'string' ? books.index : 'books-index.json')
  if (dir === undefined) usage('No book folder: add "books" to .tei-editor.json or pass --dir')
  const join = (p: string) => [opts.folder, p].filter((x) => x !== '').join('/')
  return { dir: join(dir.replace(/\/+$/, '')), index: join(index) }
}

/** Last commit time of each file under `dir`, from one `git log` pass. Empty when not a git checkout. */
function lastCommitTimes(checkout: string, dir: string): Map<string, string> {
  const times = new Map<string, string>()
  let out: string
  try {
    // A shallow clone has one commit, so every file would get the same date: leave "updated" out instead.
    const shallow = execFileSync('git', ['-C', checkout, 'rev-parse', '--is-shallow-repository'], { encoding: 'utf8' }).trim()
    if (shallow === 'true') {
      console.warn('warning: shallow clone, so "updated" is left out (clone with full history to fill it)')
      return times
    }
    out = execFileSync('git', ['-C', checkout, 'log', '--format=%x00%cI', '--name-only', '--no-renames', '--', dir || '.'], {
      encoding: 'utf8',
      maxBuffer: 1 << 30,
    })
  } catch {
    return times
  }
  let current = ''
  for (const line of out.split('\n')) {
    if (line.startsWith('\0')) current = line.slice(1)
    else if (line && current && !times.has(line)) times.set(line, current)
  }
  return times
}

async function main() {
  const opts = parseArgs(process.argv.slice(2))
  const { dir, index: indexPath } = resolveLayout(opts)
  const folder = path.join(opts.checkout, dir)
  if (!existsSync(folder)) usage(`No folder ${folder}`)

  // jsdom has no bundled types; only its DOMParser is used.
  const jsdomName = 'jsdom'
  const { JSDOM } = (await import(jsdomName)) as { JSDOM: new (html: string) => { window: { DOMParser: new () => DOMParser } } }
  const parser = new new JSDOM('').window.DOMParser()

  const files = readdirSync(folder, { withFileTypes: true })
    .filter((e) => e.isFile() && bookNameOf(e.name))
    .map((e) => e.name)
  const times = lastCommitTimes(opts.checkout, dir)

  const index: BooksIndex = { version: BOOKS_INDEX_VERSION, books: {} }
  const problems: string[] = []
  for (const name of files) {
    const file = bookFilePath(dir, name)
    try {
      const xml = readFileSync(path.join(folder, name), 'utf8')
      // The same entry the editor writes on a status change, including statusBy / statusAt
      // and `stages` from the history of `change[@type="status"]`, so a rebuilt index does not drop who changed it and when.
      const entry: BooksIndexEntry = bookIndexEntry(file, xml, parser)
      const updated = times.get(file)
      if (updated) entry.updated = updated
      index.books[bookNameOf(name)!] = entry
    } catch (error) {
      const why = error instanceof BooksIndexError ? error.message : String(error)
      problems.push(`${file}: ${why} (left out of the index)`)
    }
  }

  // The status list lives in .tei-editor.json and is not read here: count the ids as they are written.
  const perId = new Map<string, number>()
  for (const e of Object.values(index.books)) perId.set(e.status ?? '', (perId.get(e.status ?? '') ?? 0) + 1)
  const parts = [...perId].filter(([id]) => id).sort(([a], [b]) => a.localeCompare(b)).map(([id, n]) => `${n} ${id}`)
  parts.push(`${perId.get('') ?? 0} not set`)
  console.log(`${Object.keys(index.books).length} books in ${dir || '(root)'}: ${parts.join(', ')}`)
  for (const p of problems) console.warn(`warning: ${p}`)

  const text = serializeBooksIndex(index)
  const target = path.join(opts.checkout, indexPath)
  if (opts.check) {
    const current = existsSync(target) ? readFileSync(target, 'utf8') : null
    if (current === text) {
      console.log(`${indexPath} is up to date`)
    } else {
      console.error(current === null ? `${indexPath} does not exist` : `${indexPath} is out of date; run without --check to rebuild it`)
      process.exit(1)
    }
  } else {
    writeFileSync(target, text)
    console.log(`Wrote ${indexPath}`)
  }
  if (problems.length > 0) process.exitCode = 1
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error)
  process.exit(1)
})
