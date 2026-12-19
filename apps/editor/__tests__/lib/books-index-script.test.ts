// scripts/books-index.ts reads the whole status history from the book files and writes index version 2 (with `stages`).

import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { parseBooksIndex } from '@/lib/ocr-books'

const script = path.resolve(__dirname, '../../scripts/books-index.ts')

const book = (changes: string, status: string) => `<?xml version="1.0" encoding="UTF-8"?>
<TEI xmlns="http://www.tei-c.org/ns/1.0">
  <teiHeader>
    <fileDesc><titleStmt><title>T</title></titleStmt></fileDesc>
    <revisionDesc status="${status}">
      <listChange>
${changes}
        <change when="2025-07-03">x</change>
      </listChange>
    </revisionDesc>
  </teiHeader>
  <text><body><p><pb n="1"/>a</p></body></text>
</TEI>
`
const c = (status: string, who: string, when: string) => `        <change type="status" status="${status}" when="${when}" who="https://github.com/${who}"/>`

function run(args: string[]) {
  try {
    const out = execFileSync('node', [script, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
    return { code: 0, out }
  } catch (e) {
    const err = e as { status: number; stdout: string; stderr: string }
    return { code: err.status, out: err.stdout + err.stderr }
  }
}

// Each run starts Node anew, which takes seconds on a busy machine.
describe('books-index script', { timeout: 30_000 }, () => {
  let dir: string
  beforeEach(() => {
    dir = mkdtempSync(path.join(tmpdir(), 'books-index-'))
    mkdirSync(path.join(dir, 'docs'))
    writeFileSync(path.join(dir, '.tei-editor.json'), JSON.stringify({ mode: 'ocr', books: { layout: 'file-per-book', dir: 'docs' } }))
    // Sent back: checked, in progress, done (again), done, in progress (newest first).
    const history = [
      c('checked', 'lead', '2026-12-20T02:10:00Z'),
      c('in-progress', 'lead', '2026-12-19T00:00:00Z'),
      c('done', 'bob', '2026-12-18T07:31:12Z'),
      c('done', 'alice', '2026-12-10T00:00:00Z'),
      c('in-progress', 'alice', '2026-12-01T00:00:00Z'),
    ].join('\n')
    writeFileSync(path.join(dir, 'docs', '001-01.xml'), book(history, 'checked'))
    writeFileSync(path.join(dir, 'docs', '001-02.xml'), book('', 'todo'))
  })
  afterEach(() => rmSync(dir, { recursive: true, force: true }))

  it('writes version 2 with the latest change per status, and --check agrees', () => {
    const result = run([dir])
    expect(result.code).toBe(0)
    const index = parseBooksIndex(readFileSync(path.join(dir, 'books-index.json'), 'utf8'))
    expect(JSON.parse(readFileSync(path.join(dir, 'books-index.json'), 'utf8')).version).toBe(2)
    expect(index.books['001-01'].stages).toEqual({
      checked: { by: 'lead', at: '2026-12-20T02:10:00Z' },
      'in-progress': { by: 'lead', at: '2026-12-19T00:00:00Z' },
      done: { by: 'bob', at: '2026-12-18T07:31:12Z' },
    })
    expect(index.books['001-01']).toMatchObject({ statusBy: 'lead', statusAt: '2026-12-20T02:10:00Z' })
    expect(index.books['001-02'].stages).toBeUndefined()
    expect(run([dir, '--check']).code).toBe(0)
  })

  it('--check fails on an index of version 1 (it has no stages)', () => {
    writeFileSync(
      path.join(dir, 'books-index.json'),
      '{\n  "version": 1,\n  "books": {\n    "001-01": {"file":"docs/001-01.xml","title":"T","pages":1,"status":"checked"}\n  }\n}\n',
    )
    const result = run([dir, '--check'])
    expect(result.code).toBe(1)
    expect(result.out).toContain('out of date')
  })
})
