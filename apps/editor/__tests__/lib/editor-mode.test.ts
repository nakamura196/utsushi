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
  workflowStatusesOf,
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
      base: '',
    })
  })

  it('reads an explicit OCR mode', () => {
    expect(parseModeConfig('{"mode":"ocr"}')).toEqual({ mode: 'ocr', source: 'file', base: '' })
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
      base: '',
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
    expect(booksConfigOf(parseModeConfig('{"mode":"genetic"}'))).toEqual({ layout: 'folder-per-book', root: '' })
    expect(booksConfigOf(parseModeConfig('{"mode":"genetic","books":true}'))).toEqual({ layout: 'folder-per-book', root: '' })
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
    expect(config).toEqual({ mode: 'ocr', source: 'default', base: '' })
  })

  it('a directory of that name → OCR mode (default)', async () => {
    const config = await fetchModeConfig('o', 'r', async () => respond(200, { type: 'directory', files: [] }))
    expect(config.mode).toBe('ocr')
  })

  it('a genetic file → genetic mode', async () => {
    const config = await fetchModeConfig('o', 'r', async () =>
      respond(200, fileBody('{ "mode": "genetic", "profile": "ge-v1" }\n')),
    )
    expect(config).toEqual({ mode: 'genetic', profile: 'ge-v1', source: 'file', base: '' })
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
      base: '',
    })
    await expect(resolveEditorMode('toyo-bunko', 'ocr-repo', fetcher, 'feat/trial')).resolves.toEqual({
      mode: 'genetic',
      profile: 'ge-v1',
      source: 'file',
      base: '',
    })
    // Both branches are cached independently.
    await resolveEditorMode('toyo-bunko', 'ocr-repo', fetcher, 'feat/trial')
    expect(fetcher).toHaveBeenCalledTimes(2)
    const trialUrl = new URL(String(fetcher.mock.calls[1][0]), 'http://x')
    expect(trialUrl.searchParams.get('ref')).toBe('feat/trial')
  })
})

describe('per-folder .tei-editor.json (docs/plans/editor-modes.md, "Per-folder configuration")', () => {
  // A fake repository: path → file text.
  function repoFetcher(files: Record<string, string>) {
    return vi.fn(async (input: string) => {
      const path = new URL(input, 'http://x').searchParams.get('path') ?? ''
      return path in files ? respond(200, fileBody(files[path])) : respond(404)
    })
  }
  const paths = (f: ReturnType<typeof repoFetcher>) =>
    f.mock.calls.map((c) => new URL(String(c[0]), 'http://x').searchParams.get('path'))

  it('the nearest file wins, walking up from the folder', async () => {
    const fetcher = repoFetcher({
      'genetic/.tei-editor.json': '{"mode":"genetic"}',
      '.tei-editor.json': '{"mode":"ocr"}',
    })
    const config = await fetchModeConfig('o', 'r', fetcher, undefined, 'genetic/bakin-letters')
    expect(config).toMatchObject({ mode: 'genetic', base: 'genetic' })
    expect(booksConfigOf(config)).toEqual({ layout: 'folder-per-book', root: 'genetic' })
    expect(paths(fetcher)).toEqual(['genetic/bakin-letters/.tei-editor.json', 'genetic/.tei-editor.json'])
  })

  it('a root file still applies to every folder (existing repositories)', async () => {
    const fetcher = repoFetcher({ '.tei-editor.json': '{"mode":"genetic"}' })
    await expect(fetchModeConfig('o', 'r', fetcher, undefined, 'a/b')).resolves.toMatchObject({ mode: 'genetic', base: '' })
    expect(paths(fetcher)).toEqual(['a/b/.tei-editor.json', 'a/.tei-editor.json', '.tei-editor.json'])
  })

  it('no file anywhere → OCR default', async () => {
    await expect(fetchModeConfig('o', 'r', repoFetcher({}), undefined, 'ocr')).resolves.toEqual(DEFAULT_MODE_CONFIG)
  })

  it('book paths are relative to the folder holding the file', async () => {
    const fetcher = repoFetcher({
      'books/.tei-editor.json': '{"mode":"ocr","books":{"layout":"file-per-book","dir":"tei","index":"books-index.json"}}',
    })
    const config = await fetchModeConfig('o', 'r', fetcher, undefined, 'books/tei')
    expect(booksConfigOf(config)).toEqual({ layout: 'file-per-book', dir: 'books/tei', index: 'books/books-index.json' })
  })

  it('a broken nearer file is an error, not a reason to look further up', async () => {
    const fetcher = repoFetcher({ 'genetic/.tei-editor.json': '{"mode":', '.tei-editor.json': '{"mode":"ocr"}' })
    await expect(fetchModeConfig('o', 'r', fetcher, undefined, 'genetic')).rejects.toMatchObject({ code: 'invalid-json' })
  })

  it('each folder is read once per page load, shared by its subfolders', async () => {
    const fetcher = repoFetcher({ 'genetic/.tei-editor.json': '{"mode":"genetic"}' })
    await resolveEditorMode('o', 'r', fetcher, undefined, 'genetic/a')
    await resolveEditorMode('o', 'r', fetcher, undefined, 'genetic/b')
    await resolveEditorMode('o', 'r', fetcher, undefined, 'genetic')
    expect(paths(fetcher)).toEqual(['genetic/a/.tei-editor.json', 'genetic/.tei-editor.json', 'genetic/b/.tei-editor.json'])
  })
})

describe('statuses in .tei-editor.json (docs/plans/workflow-status.md, (a))', () => {
  const toyo = `{
    "mode": "ocr",
    "books": { "layout": "file-per-book", "dir": "docs" },
    "statuses": [
      { "id": "todo",        "label": { "ja": "準備済",   "en": "Ready" } },
      { "id": "in-progress", "label": { "ja": "作業中",   "en": "In progress" } },
      { "id": "done",        "label": { "ja": "作業完了", "en": "Work done" }, "credit": true },
      { "id": "checked",     "label": "Checked" }
    ]
  }`
  const withStatuses = (statuses: unknown) => JSON.stringify({ mode: 'ocr', statuses })
  const codeOf = (text: string) => {
    try {
      parseModeConfig(text)
    } catch (e) {
      return e instanceof ModeConfigError ? e.code : 'other'
    }
    return 'none'
  }

  it('reads the list in order, with labels and the credit flag', () => {
    const config = parseModeConfig(toyo)
    expect(config.statuses?.map((s) => s.id)).toEqual(['todo', 'in-progress', 'done', 'checked'])
    expect(config.statuses?.[0].label).toEqual({ ja: '準備済', en: 'Ready' })
    expect(config.statuses?.[3].label).toBe('Checked')
    expect(config.statuses?.filter((s) => s.credit).map((s) => s.id)).toEqual(['done'])
    expect(workflowStatusesOf(config)).toBe(config.statuses)
  })

  it('no "statuses" means the default three', () => {
    const config = parseModeConfig('{"mode":"ocr"}')
    expect(config.statuses).toBeUndefined()
    expect(workflowStatusesOf(config).map((s) => s.id)).toEqual(['todo', 'in-progress', 'done'])
  })

  it('a label with one language is enough', () => {
    expect(parseModeConfig(withStatuses([{ id: 'a', label: { en: 'A' } }])).statuses).toEqual([{ id: 'a', label: { en: 'A' } }])
  })

  it.each([
    ['not a list', {}],
    ['an empty list', []],
    ['an item that is not an object', ['todo']],
    ['no id', [{ label: 'x' }]],
    ['an id with capitals', [{ id: 'Todo', label: 'x' }]],
    ['an id starting with a digit', [{ id: '1st', label: 'x' }]],
    ['an id in Japanese', [{ id: '準備済', label: 'x' }]],
    ['an id with an underscore', [{ id: 'in_progress', label: 'x' }]],
    ['a duplicate id', [{ id: 'a', label: 'x' }, { id: 'a', label: 'y' }]],
    ['no label', [{ id: 'a' }]],
    ['an empty label', [{ id: 'a', label: '' }]],
    ['a label object with neither language', [{ id: 'a', label: {} }]],
    ['a label object with another language', [{ id: 'a', label: { fr: 'x' } }]],
    ['a label that is not text', [{ id: 'a', label: 3 }]],
    ['a credit that is not a boolean', [{ id: 'a', label: 'x', credit: 'yes' }]],
    ['two credit statuses', [{ id: 'a', label: 'x', credit: true }, { id: 'b', label: 'y', credit: true }]],
  ])('rejects %s as a config error', (_label, statuses) => {
    expect(codeOf(withStatuses(statuses))).toBe('invalid-config')
  })

  it('credit: false is allowed on any number of statuses', () => {
    expect(codeOf(withStatuses([{ id: 'a', label: 'x', credit: false }, { id: 'b', label: 'y', credit: false }]))).toBe('none')
  })

  it('the nearest config decides the list: a nearer file without "statuses" has the default three', async () => {
    const fetcher = async (input: string) => {
      const path = new URL(input, 'http://x').searchParams.get('path')
      if (path === 'docs/.tei-editor.json') return respond(200, fileBody('{"mode":"ocr"}'))
      if (path === '.tei-editor.json') return respond(200, fileBody(toyo))
      return respond(404)
    }
    const near = await fetchModeConfig('o', 'r', fetcher, undefined, 'docs')
    expect(workflowStatusesOf(near).map((s) => s.id)).toEqual(['todo', 'in-progress', 'done'])
    const far = await fetchModeConfig('o', 'r', fetcher, undefined, '')
    expect(workflowStatusesOf(far).map((s) => s.id)).toEqual(['todo', 'in-progress', 'done', 'checked'])
  })

  it('a bad list is a config error from the file that holds it', async () => {
    await expect(
      fetchModeConfig('o', 'r', async () => respond(200, fileBody(withStatuses([])))),
    ).rejects.toMatchObject({ code: 'invalid-config' })
  })
})
