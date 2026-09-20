import {
  DEFAULT_PADDLE_ENDPOINT,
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
  const fn = jest.fn()
  responses.forEach((r) => fn.mockResolvedValueOnce(r))
  global.fetch = fn as unknown as typeof fetch
  return fn
}

/** A canvas-shaped stand-in; jsdom has no real 2D context. */
function fakeCanvas(width = 100, height = 400): OcrInput {
  return { width, height } as unknown as OcrInput
}

beforeEach(() => {
  window.localStorage.clear()
  jest.spyOn(document, 'createElement').mockImplementation(
    () =>
      ({
        width: 0,
        height: 0,
        getContext: () => ({ drawImage: jest.fn() }),
        toDataURL: () => 'data:image/jpeg;base64,AAAA',
      }) as unknown as HTMLElement,
  )
})

afterEach(() => {
  jest.restoreAllMocks()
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
      launcher: PADDLE_LAUNCHER_PATH,
    })
  })

  it('tells the user to start the launcher when the server is down', async () => {
    global.fetch = jest.fn().mockRejectedValue(new Error('refused')) as unknown as typeof fetch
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

  it('propagates a cancellation instead of blaming the launcher', async () => {
    const abort = Object.assign(new Error('aborted'), { name: 'AbortError' })
    global.fetch = jest.fn().mockRejectedValue(abort) as unknown as typeof fetch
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

  it('refuses full-page OCR, pointing at the per-zone flow', async () => {
    await expect(new PaddleLocalOcrEngine().recognizeImage()).rejects.toMatchObject({
      key: 'paddleFullPage',
      message: expect.stringMatching(/one line at a time/),
    })
  })
})

describe('error messages', () => {
  // The engine only carries a key; the wording lives in the message files. A
  // key with no entry would reach the proofreader as a raw key name.
  const thrown = ['paddleLoading', 'paddleUnreachable', 'paddleHttp', 'paddleFullPage']

  it.each([
    ['en', en.Ocr.errors],
    ['ja', ja.Ocr.errors],
  ])('%s has wording for every key the engine throws', (_locale, errors) => {
    expect(Object.keys(errors).sort()).toEqual([...thrown].sort())
  })
})
