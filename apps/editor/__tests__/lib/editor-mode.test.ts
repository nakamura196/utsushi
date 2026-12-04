// `.tei-editor.json` decides the editor (docs/plans/editor-modes.md, Stage 1).
// No file must mean the OCR mode, so Toyo Bunko repositories keep working unchanged.

import {
  booksConfigOf,
  clearEditorModeCache,
  DEFAULT_MODE_CONFIG,
  fetchModeConfig,
  MODE_CONFIG_PATH,
  ModeConfigError,
  parseModeConfig,
  resolveEditorMode,
} from '@/lib/editor-mode'

function b64(text: string): string {
  return Buffer.from(text, 'utf8').toString('base64')
}

function respond(status: number, body?: unknown): Response {
  return { status, ok: status >= 200 && status < 300, json: async () => body } as Response
}

const fileBody = (text: string) => ({ type: 'file', content: { content: b64(text) } })

beforeEach(() => clearEditorModeCache())

describe('parseModeConfig', () => {
  it('reads the genetic mode and its profile', () => {
    expect(parseModeConfig('{"mode":"genetic","profile":"ge-v1"}')).toEqual({
      mode: 'genetic',
      profile: 'ge-v1',
      source: 'file',
    })
  })

  it('reads an explicit OCR mode', () => {
    expect(parseModeConfig('{"mode":"ocr"}')).toEqual({ mode: 'ocr', source: 'file' })
  })

  it.each([
    ['not JSON', '{mode:', 'invalid-json'],
    ['an array', '["genetic"]', 'invalid-config'],
    ['no mode', '{"profile":"ge-v1"}', 'invalid-config'],
    ['an unknown mode', '{"mode":"collation"}', 'unknown-mode'],
    ['a non-string profile', '{"mode":"genetic","profile":1}', 'invalid-config'],
  ])('rejects %s instead of falling back to OCR', (_label, text, code) => {
    expect(() => parseModeConfig(text)).toThrow(ModeConfigError)
    try {
      parseModeConfig(text)
    } catch (e) {
      expect((e as ModeConfigError).code).toBe(code)
    }
  })
})

describe('books in .tei-editor.json (docs/plans/ocr-books.md)', () => {
  it('an OCR repository with one file per book keeps the OCR mode and gets a book list', () => {
    const config = parseModeConfig('{"mode":"ocr","books":{"layout":"file-per-book","dir":"docs","index":"books-index.json"}}')
    expect(config).toEqual({
      mode: 'ocr',
      source: 'file',
      books: { layout: 'file-per-book', dir: 'docs', index: 'books-index.json' },
    })
    expect(booksConfigOf(config)).toEqual({ layout: 'file-per-book', dir: 'docs', index: 'books-index.json' })
  })

  it('file-per-book defaults: books at the root, index books-index.json', () => {
    expect(parseModeConfig('{"mode":"ocr","books":{"layout":"file-per-book"}}').books).toEqual({
      layout: 'file-per-book',
      dir: '',
      index: 'books-index.json',
    })
  })

  it('genetic repositories have the folder-per-book list with or without "books"', () => {
    expect(booksConfigOf(parseModeConfig('{"mode":"genetic"}'))).toEqual({ layout: 'folder-per-book' })
    expect(booksConfigOf(parseModeConfig('{"mode":"genetic","books":true}'))).toEqual({ layout: 'folder-per-book' })
  })

  it('OCR repositories without "books" (and the default, no file) have no book list', () => {
    expect(booksConfigOf(parseModeConfig('{"mode":"ocr"}'))).toBeNull()
    expect(booksConfigOf(parseModeConfig('{"mode":"ocr","books":false}'))).toBeNull()
    expect(booksConfigOf(DEFAULT_MODE_CONFIG)).toBeNull()
  })

  it.each([
    ['folder-per-book in an OCR repository (it would write book.json there)', '{"mode":"ocr","books":true}'],
    ['folder-per-book in an OCR repository, spelled out', '{"mode":"ocr","books":{"layout":"folder-per-book"}}'],
    ['file-per-book in a genetic repository', '{"mode":"genetic","books":{"layout":"file-per-book"}}'],
    ['an unknown layout', '{"mode":"ocr","books":{"layout":"shelf"}}'],
    ['a string', '{"mode":"ocr","books":"docs"}'],
    ['a dir going up', '{"mode":"ocr","books":{"layout":"file-per-book","dir":"../x"}}'],
    ['an absolute dir', '{"mode":"ocr","books":{"layout":"file-per-book","dir":"/docs"}}'],
    ['an empty index', '{"mode":"ocr","books":{"layout":"file-per-book","index":""}}'],
    ['a non-string index', '{"mode":"ocr","books":{"layout":"file-per-book","index":1}}'],
  ])('rejects %s', (_label, text) => {
    try {
      parseModeConfig(text)
      expect.unreachable()
    } catch (e) {
      expect(e).toBeInstanceOf(ModeConfigError)
      expect((e as ModeConfigError).code).toBe('invalid-config')
    }
  })
})

describe('fetchModeConfig', () => {
  it('asks for the file at the repository root', async () => {
    const fetcher = vi.fn(async (_input: string) => respond(404))
    await fetchModeConfig('toyo-bunko', 'kanseki-tei', fetcher)
    const url = new URL(String(fetcher.mock.calls[0][0]), 'http://x')
    expect(url.pathname).toBe('/api/github/files')
    expect(Object.fromEntries(url.searchParams)).toEqual({
      owner: 'toyo-bunko',
      repo: 'kanseki-tei',
      path: MODE_CONFIG_PATH,
    })
  })

  it('no file → OCR mode (default)', async () => {
    const config = await fetchModeConfig('o', 'r', async () => respond(404))
    expect(config).toEqual({ mode: 'ocr', source: 'default' })
  })

  it('a directory of that name → OCR mode (default)', async () => {
    const config = await fetchModeConfig('o', 'r', async () => respond(200, { type: 'directory', files: [] }))
    expect(config.mode).toBe('ocr')
  })

  it('a genetic file → genetic mode', async () => {
    const config = await fetchModeConfig('o', 'r', async () =>
      respond(200, fileBody('{ "mode": "genetic", "profile": "ge-v1" }\n')),
    )
    expect(config).toEqual({ mode: 'genetic', profile: 'ge-v1', source: 'file' })
  })

  it.each([403, 500, 502])('HTTP %i is an error, not OCR', async (status) => {
    await expect(fetchModeConfig('o', 'r', async () => respond(status, {}))).rejects.toMatchObject({
      code: 'fetch-failed',
      status,
    })
  })

  it('a network failure is an error, not OCR', async () => {
    await expect(
      fetchModeConfig('o', 'r', async () => {
        throw new TypeError('Failed to fetch')
      }),
    ).rejects.toMatchObject({ code: 'fetch-failed' })
  })
})

describe('resolveEditorMode', () => {
  it('looks a repository up once per page load (names are case-insensitive)', async () => {
    const fetcher = vi.fn(async () => respond(404))
    await resolveEditorMode('Owner', 'Repo', fetcher)
    await resolveEditorMode('owner', 'repo', fetcher)
    expect(fetcher).toHaveBeenCalledTimes(1)
  })

  it('does not remember a failure, so "try again" asks again', async () => {
    const fetcher = vi
      .fn<(input: string) => Promise<Response>>()
      .mockResolvedValueOnce(respond(500, {}))
      .mockResolvedValueOnce(respond(404))
    await expect(resolveEditorMode('o', 'r', fetcher)).rejects.toBeInstanceOf(ModeConfigError)
    await expect(resolveEditorMode('o', 'r', fetcher)).resolves.toMatchObject({ mode: 'ocr' })
    expect(fetcher).toHaveBeenCalledTimes(2)
  })

  it('caches each branch separately and passes ref to the API', async () => {
    const fetcher = vi.fn(async (input: string) => {
      const url = new URL(input, 'http://x')
      if (url.searchParams.get('ref') === 'feat/trial') {
        return respond(200, fileBody('{"mode":"genetic","profile":"ge-v1"}'))
      }
      return respond(404)
    })
    await expect(resolveEditorMode('toyo-bunko', 'ocr-repo', fetcher)).resolves.toEqual({
      mode: 'ocr',
      source: 'default',
    })
    await expect(resolveEditorMode('toyo-bunko', 'ocr-repo', fetcher, 'feat/trial')).resolves.toEqual({
      mode: 'genetic',
      profile: 'ge-v1',
      source: 'file',
    })
    // Both branches are cached independently.
    await resolveEditorMode('toyo-bunko', 'ocr-repo', fetcher, 'feat/trial')
    expect(fetcher).toHaveBeenCalledTimes(2)
    const trialUrl = new URL(String(fetcher.mock.calls[1][0]), 'http://x')
    expect(trialUrl.searchParams.get('ref')).toBe('feat/trial')
  })
})
