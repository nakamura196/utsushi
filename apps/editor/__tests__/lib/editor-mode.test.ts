// `.tei-editor.json` decides the editor (docs/plans/editor-modes.md, Stage 1).
// No file must mean the OCR mode, so Toyo Bunko repositories keep working unchanged.

import {
  clearEditorModeCache,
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
