import {
  DEFAULT_PADDLE_ENDPOINT,
  LOCAL_OCR_APP_URL,
  PADDLE_LAUNCHER_PATH,
  PADDLE_LOCAL_ENDPOINT_KEY,
  PaddleLocalOcrEngine,
  normalizeText,
  resolveEndpoint,
  toJpegDataUrl,
} from '@/lib/ocr/engines/paddle-local'
import type { OcrInput } from '@/lib/ocr/types'
import en from '@/messages/en.json'
import ja from '@/messages/ja.json'

const okHealth = { ok: true }

function mockFetch(...responses: unknown[]) {
  const fn = vi.fn()
  responses.forEach((r) => fn.mockResolvedValueOnce(r))
  global.fetch = fn as unknown as typeof fetch
  return fn
}

/** Stub the Local Network Access permission. jsdom has no `navigator.
 *  permissions`, which is also what a browser without the permission looks
 *  like to the engine. */
function mockPermission(state: PermissionState) {
  Object.defineProperty(navigator, 'permissions', {
    configurable: true,
    value: { query: vi.fn().mockResolvedValue({ state }) },
  })
}

/** A canvas-shaped stand-in; jsdom has no real 2D context. */
function fakeCanvas(width = 100, height = 400): OcrInput {
  return { width, height } as unknown as OcrInput
}

beforeEach(() => {
  window.localStorage.clear()
  vi.spyOn(document, 'createElement').mockImplementation(
    () =>
      ({
        width: 0,
        height: 0,
        getContext: () => ({ drawImage: vi.fn() }),
        toDataURL: () => 'data:image/jpeg;base64,AAAA',
      }) as unknown as HTMLElement,
  )
})

afterEach(() => {
  vi.restoreAllMocks()
  Reflect.deleteProperty(navigator, 'permissions')
})

describe('resolveEndpoint', () => {
  it('defaults to the local llama-server port', () => {
    expect(resolveEndpoint()).toBe(DEFAULT_PADDLE_ENDPOINT)
  })

  it('honours the stored override and trims trailing slashes', () => {
    window.localStorage.setItem(PADDLE_LOCAL_ENDPOINT_KEY, 'http://127.0.0.1:9000//')
    expect(resolveEndpoint()).toBe('http://127.0.0.1:9000')
  })
})

describe('normalizeText', () => {
  it('removes the whitespace the model inserts between glyphs', () => {
    expect(normalizeText(' 般若 波羅\n蜜多 ')).toBe('般若波羅蜜多')
  })

  it('tolerates a missing or non-string payload', () => {
    expect(normalizeText(undefined)).toBe('')
    expect(normalizeText(42)).toBe('')
  })
})

describe('toJpegDataUrl', () => {
  it('rejects an empty image', () => {
    expect(() => toJpegDataUrl(fakeCanvas(0, 0))).toThrow(/empty image/)
  })

  it('produces a JPEG data URL', () => {
    expect(toJpegDataUrl(fakeCanvas())).toBe('data:image/jpeg;base64,AAAA')
  })
})

describe('PaddleLocalOcrEngine', () => {
  it('exposes local-server metadata', () => {
    const engine = new PaddleLocalOcrEngine()
    expect(engine.meta.id).toBe('paddle-local')
    expect(engine.meta.modelLoad).toEqual({
      kind: 'local-server',
      endpoint: DEFAULT_PADDLE_ENDPOINT,
      app: LOCAL_OCR_APP_URL,
      launcher: PADDLE_LAUNCHER_PATH,
    })
  })

  it('tells the user to start the launcher when the server is down', async () => {
    global.fetch = vi.fn().mockRejectedValue(new Error('refused')) as unknown as typeof fetch
    await expect(new PaddleLocalOcrEngine().init()).rejects.toMatchObject({
      key: 'paddleUnreachable',
      message: expect.stringMatching(/not reachable/),
    })
  })

  // llama-server answers 503 "Loading model" for a few seconds after launch;
  // that must not read as "you forgot to start it".
  it('separates "still loading the model" from "not started"', async () => {
    mockFetch({ ok: false, status: 503, statusText: 'Service Unavailable' })
    await expect(new PaddleLocalOcrEngine().init()).rejects.toMatchObject({
      key: 'paddleLoading',
    })
  })

  // Chrome leaves the request pending while its Local Network Access prompt is
  // on screen. Without the deadline in `init` the OCR button spun forever with
  // nothing on screen (measured against the deployed site, Chrome 153).
  it('asks the user to answer the browser prompt when nothing answers', async () => {
    mockPermission('prompt')
    global.fetch = vi
      .fn()
      .mockRejectedValue(
        Object.assign(new Error('timed out'), { name: 'TimeoutError' }),
      ) as unknown as typeof fetch
    await expect(new PaddleLocalOcrEngine().init()).rejects.toMatchObject({
      key: 'paddlePermissionPrompt',
    })
  })

  it('blames the browser, not the launcher, when the permission is denied', async () => {
    mockPermission('denied')
    global.fetch = vi.fn().mockRejectedValue(new Error('failed')) as unknown as typeof fetch
    await expect(new PaddleLocalOcrEngine().init()).rejects.toMatchObject({
      key: 'paddlePermissionBlocked',
    })
  })

  it('still blames the launcher once the browser has granted access', async () => {
    mockPermission('granted')
    global.fetch = vi.fn().mockRejectedValue(new Error('refused')) as unknown as typeof fetch
    await expect(new PaddleLocalOcrEngine().init()).rejects.toMatchObject({
      key: 'paddleUnreachable',
    })
  })

  it('propagates a cancellation instead of blaming the launcher', async () => {
    const abort = Object.assign(new Error('aborted'), { name: 'AbortError' })
    global.fetch = vi.fn().mockRejectedValue(abort) as unknown as typeof fetch
    await expect(new PaddleLocalOcrEngine().init()).rejects.toThrow(/aborted/)
  })

  it('posts the crop and returns the whitespace-stripped reading', async () => {
    const fetchMock = mockFetch(okHealth, {
      ok: true,
      json: async () => ({ choices: [{ message: { content: '般若 波羅蜜多' } }] }),
    })
    const result = await new PaddleLocalOcrEngine().recognizeRegion(fakeCanvas())

    expect(result.text).toBe('般若波羅蜜多')
    expect(result.detections).toEqual([])
    const [url, opts] = fetchMock.mock.calls[1]
    expect(url).toBe(`${DEFAULT_PADDLE_ENDPOINT}/v1/chat/completions`)
    const body = JSON.parse((opts as RequestInit).body as string)
    expect(body.temperature).toBe(0)
    expect(body.messages[0].content[0].image_url.url).toMatch(/^data:image\/jpeg/)
  })

  it('surfaces a non-OK response from the local server', async () => {
    mockFetch(okHealth, { ok: false, status: 503, statusText: 'Service Unavailable' })
    await expect(new PaddleLocalOcrEngine().recognizeRegion(fakeCanvas())).rejects.toMatchObject({
      key: 'paddleHttp',
      message: expect.stringMatching(/503/),
    })
  })

  it('reads a whole page through /v1/ocr and scales boxes to the input', async () => {
    const fetchMock = mockFetch(okHealth, {
      ok: true,
      json: async () => ({
        width: 1000,
        height: 500,
        lines: [
          { text: '般若 心経', box: { x: 100, y: 50, w: 20, h: 300 } },
          { text: '', box: { x: 0, y: 0, w: 1, h: 1 } },
          { text: '割注', box: null },
          { text: '観自在', box: { x: 60, y: 50, w: 20, h: 200 } },
        ],
      }),
    })
    const result = await new PaddleLocalOcrEngine().recognizeImage(fakeCanvas(2000, 1000))

    const [url, opts] = fetchMock.mock.calls[1]
    expect(url).toBe(`${DEFAULT_PADDLE_ENDPOINT}/v1/ocr`)
    const body = JSON.parse((opts as RequestInit).body as string)
    // `mode` for 0.1.6, `lines` for 0.1.5; a whole page sends no region.
    expect(body).toMatchObject({ engine: 'paddle-vl', lines: true, mode: 'lines' })
    expect(body.region).toBeUndefined()
    expect(body.image).toMatch(/^data:image\/jpeg/)
    // Order is the app's reading order; empty lines are dropped, a line
    // without a position is kept in its place with no box.
    expect(result.detections).toEqual([
      { box: [200, 100, 40, 600], text: '般若心経' },
      { box: null, text: '割注' },
      { box: [120, 100, 40, 400], text: '観自在' },
    ])
    expect(result.text).toBe('般若心経\n割注\n観自在')
    // 0.1.5 sends no check.
    expect(result.check).toBeUndefined()
  })

  it('sends a range as a region covering the whole (shrunk) image', async () => {
    const fetchMock = mockFetch(okHealth, {
      ok: true,
      json: async () => ({ width: 600, height: 3600, lines: [] }),
    })
    // 2400 x 9600 is four times the 2400² budget, so the JPEG is halved.
    await new PaddleLocalOcrEngine().recognizeImage(fakeCanvas(2400, 9600), { range: true })
    const body = JSON.parse((fetchMock.mock.calls[1][1] as RequestInit).body as string)
    expect(body.region).toEqual({ x: 0, y: 0, w: 1200, h: 4800 })
  })

  it('passes on the app\'s own check of the reading', async () => {
    mockFetch(okHealth, {
      ok: true,
      json: async () => ({
        width: 100,
        height: 100,
        mode: 'lines',
        lines: [{ text: '睨', box: { x: 1, y: 2, w: 3, h: 4 } }],
        check: { placed: 1, unplaced: 0, plain_lines: 3, plain_chars: 9, problems: ['stopped_early'] },
        plain: '睨\n研計切\n視也',
      }),
    })
    const result = await new PaddleLocalOcrEngine().recognizeImage(fakeCanvas(100, 100))
    expect(result.check).toEqual({
      placed: 1,
      unplaced: 0,
      plainLines: 3,
      plainChars: 9,
      problems: ['stopped_early'],
    })
  })

  it('asks for a newer Local OCR when the server has no /v1/ocr', async () => {
    mockFetch(okHealth, { ok: false, status: 404, statusText: 'Not Found', json: async () => ({}) })
    await expect(new PaddleLocalOcrEngine().recognizeImage(fakeCanvas())).rejects.toMatchObject({
      key: 'paddleFullPageNeedsApp',
    })
  })

  it('tells the user to read a smaller range when the app stops a runaway page', async () => {
    mockFetch(okHealth, {
      ok: false,
      status: 422,
      statusText: 'Unprocessable Entity',
      json: async () => ({ error: 'runaway' }),
    })
    await expect(new PaddleLocalOcrEngine().recognizeImage(fakeCanvas())).rejects.toMatchObject({
      key: 'paddleRunaway',
    })
  })

  it('points at the app when the model has not been downloaded', async () => {
    mockFetch(okHealth, {
      ok: false,
      status: 409,
      statusText: 'Conflict',
      json: async () => ({ error: 'not_fetched', engine: 'paddle-vl' }),
    })
    await expect(new PaddleLocalOcrEngine().recognizeImage(fakeCanvas())).rejects.toMatchObject({
      key: 'paddleNotFetched',
    })
  })
})

describe('error messages', () => {
  // The local engines only carry a key; the wording lives in the message files. A
  // key with no entry would reach the proofreader as a raw key name.
  const thrown = [
    'paddleLoading',
    'paddleUnreachable',
    'paddlePermissionPrompt',
    'paddlePermissionBlocked',
    'paddleHttp',
    'paddleFullPageNeedsApp',
    'paddleNotFetched',
    'paddleRunaway',
    'tongguUnreachable',
    'tongguNeedsApp',
    'tongguNotFetched',
    'tongguHttp',
  ]

  it.each([
    ['en', en.Ocr.errors],
    ['ja', ja.Ocr.errors],
  ])('%s has wording for every key the engine throws', (_locale, errors) => {
    expect(Object.keys(errors).sort()).toEqual([...thrown].sort())
  })
})
