import { TongguLocalOcrEngine, toLines } from '@/lib/ocr/engines/tonggu-local'
import { __clearEnginesForTests, registerEngine } from '@/lib/ocr/registry'
import type { OcrEngine, OcrInput } from '@/lib/ocr/types'

const ok = (body: unknown) => ({ ok: true, status: 200, json: async () => body })
const engines = (ready = true) => ok({ engines: [{ id: 'paddle-vl', ready: true }, { id: 'tonggu-ocr', ready }] })
const page = { width: 1000, height: 800 } as unknown as OcrInput
let drawn: { width: number; height: number; fill?: string }[]

function mockFetch(...responses: unknown[]) {
  const fn = vi.fn()
  for (const r of responses) {
    if (r instanceof Error) fn.mockRejectedValueOnce(r)
    else fn.mockResolvedValueOnce(r)
  }
  global.fetch = fn as unknown as typeof fetch
  return fn
}
const bodyOf = (fn: ReturnType<typeof vi.fn>, call: number) => JSON.parse(fn.mock.calls[call][1].body)

beforeEach(() => {
  window.localStorage.clear()
  __clearEnginesForTests()
  drawn = []
  vi.spyOn(document, 'createElement').mockImplementation(() => {
    const canvas = {
      width: 0,
      height: 0,
      getContext: () => ({
        drawImage: vi.fn(),
        fillRect: vi.fn(),
        getImageData: () => ({ data: new Uint8ClampedArray([200, 190, 170, 255, 10, 10, 10, 255, 210, 195, 175, 255]) }),
        set fillStyle(v: string) {
          drawn.push({ width: canvas.width, height: canvas.height, fill: v })
        },
      }),
      toDataURL: () => 'data:image/jpeg;base64,AAAA',
    }
    return canvas as unknown as HTMLElement
  })
})
afterEach(() => {
  vi.restoreAllMocks()
  Reflect.deleteProperty(navigator, 'permissions')
})

describe('toLines', () => {
  it('breaks at both kinds of relation mark', () => {
    expect(toLines('顰<left>毗\n賔 切<right|down>軛')).toEqual(['顰', '毗', '賔切', '軛'])
    expect(toLines(undefined)).toEqual([])
  })
})

describe('init', () => {
  const init = () => new TongguLocalOcrEngine().init()

  it('passes when the app has the model', async () => {
    const fn = mockFetch(engines())
    await expect(init()).resolves.toBeUndefined()
    expect(fn.mock.calls[0][0]).toBe('http://127.0.0.1:8080/v1/engines')
  })
  it('tells the states of the app apart', async () => {
    mockFetch(engines(false))
    await expect(init()).rejects.toMatchObject({ key: 'tongguNotFetched' })
    mockFetch(ok({ engines: [{ id: 'paddle-vl', ready: true }] }))
    await expect(init()).rejects.toMatchObject({ key: 'tongguNeedsApp' })
    mockFetch({ ok: false, status: 404 })
    await expect(init()).rejects.toMatchObject({ key: 'tongguNeedsApp' })
    mockFetch(new TypeError('Failed to fetch'))
    await expect(init()).rejects.toMatchObject({
      key: 'tongguUnreachable',
      values: { origin: window.location.origin },
    })
  })
  it('names the browser permission when that is what is in the way', async () => {
    Object.defineProperty(navigator, 'permissions', {
      configurable: true,
      value: { query: vi.fn().mockResolvedValue({ state: 'denied' }) },
    })
    mockFetch(new TypeError('Failed to fetch'))
    await expect(init()).rejects.toMatchObject({ key: 'paddlePermissionBlocked' })
  })
})

describe('recognizeRegion', () => {
  it('reads the crop with a paper-coloured margin as wide as its short side', async () => {
    const fn = mockFetch(engines(), ok({ text: '賔切<left>蹙\n子六' }))
    const crop = { width: 60, height: 200 } as unknown as OcrInput
    const result = await new TongguLocalOcrEngine().recognizeRegion(crop)
    expect(result.text).toBe('賔切蹙子六')
    expect(drawn).toEqual([{ width: 180, height: 320, fill: 'rgb(200, 190, 170)' }])
    expect(bodyOf(fn, 1).engine).toBe('tonggu-ocr')
  })
  it('scales large glyphs down, which the model misreads', async () => {
    const sizes: number[] = []
    mockFetch(engines(), ok({ text: '顰蹙' }))
    vi.mocked(document.createElement).mockImplementation(() => {
      const canvas = {
        width: 0,
        height: 0,
        getContext: () => ({ drawImage: vi.fn(), fillRect: vi.fn(), getImageData: () => ({ data: [1, 1, 1, 255] }) }),
        toDataURL: () => {
          sizes.push(canvas.width * canvas.height)
          return 'data:image/jpeg;base64,AAAA'
        },
      }
      return canvas as unknown as HTMLElement
    })
    await new TongguLocalOcrEngine().recognizeRegion({ width: 318, height: 671 } as unknown as OcrInput)
    expect(sizes).toHaveLength(1)
    expect(sizes[0]).toBeGreaterThan(115_000)
    expect(sizes[0]).toBeLessThan(121_000)
  })
  it('reports a failed reading', async () => {
    mockFetch(engines(), { ok: false, status: 500, statusText: 'Server Error' })
    await expect(
      new TongguLocalOcrEngine().recognizeRegion({ width: 60, height: 200 } as unknown as OcrInput),
    ).rejects.toMatchObject({ key: 'tongguHttp', values: { status: 500 } })
  })
})

describe('recognizeImage', () => {
  const text = ok({ text: '甲乙丙丁\n戊己庚辛' })
  const line = (t: string, x: number) => ({ text: t, box: { x, y: 0, w: 5, h: 50 } })

  it('keeps its own text and order, and takes positions from PaddleOCR-VL', async () => {
    const fn = mockFetch(
      engines(), text,
      ok({ width: 500, height: 400, lines: [line('戊巳庚辛', 10), line('甲乙丙丁', 20)] }),
    )
    const result = await new TongguLocalOcrEngine().recognizeImage(page)
    expect(result.detections).toEqual([
      { text: '甲乙丙丁', box: [40, 0, 10, 100] },
      { text: '戊己庚辛', box: [20, 0, 10, 100] },
    ])
    expect(bodyOf(fn, 2)).toMatchObject({ engine: 'paddle-vl', lines: true })
    expect(bodyOf(fn, 2)).not.toHaveProperty('mode')
    expect(drawn).toEqual([])
  })

  describe('when the app can find the lines itself', () => {
    const withLines = () =>
      ok({ engines: [{ id: 'tonggu-ocr', ready: true, modes_ready: ['text', 'lines'] }] })

    it('takes text and boxes from one reading', async () => {
      const lines = [line('甲乙丙丁', 20), { text: '戊己庚辛', box: null }]
      const fn = mockFetch(withLines(), ok({ width: 500, height: 400, lines }))
      const result = await new TongguLocalOcrEngine().recognizeImage(page)
      expect(result.detections).toEqual([
        { text: '甲乙丙丁', box: [40, 0, 10, 100] },
        { text: '戊己庚辛', box: null },
      ])
      expect(fn).toHaveBeenCalledTimes(2)
      expect(bodyOf(fn, 1)).toMatchObject({ engine: 'tonggu-ocr', mode: 'lines' })
    })

    it('reads a drawn range the older way', async () => {
      const fn = mockFetch(withLines(), text, ok({ width: 500, height: 400, lines: [] }))
      registerEngine({ id: 'ndl-koten' } as never, () => ({
        recognizeImage: async () => ({ text: '', detections: [] }),
      }) as unknown as OcrEngine)
      await new TongguLocalOcrEngine().recognizeImage(page, { range: true })
      expect(bodyOf(fn, 1)).not.toHaveProperty('mode')
    })
  })

  it('names the lines only the other reading has, leaving out the ruler', async () => {
    const lines = [line('甲乙丙丁', 30), line('戊己庚辛', 20), line('壬癸子丑', 10), line('170123456', 0)]
    mockFetch(engines(), text, ok({ width: 500, height: 400, lines }))
    const result = await new TongguLocalOcrEngine().recognizeImage(page)
    expect(result.detections).toHaveLength(2)
    expect(result.missed).toEqual(['壬癸子丑'])
  })

  it.each([
    ['not downloaded', { ok: false, status: 409 }],
    ['runaway', { ok: false, status: 422 }],
    ['no positions', ok({ lines: [{ text: '甲乙丙丁', box: null }] })],
  ])('falls back to NDL for positions: %s', async (_name, reply) => {
    registerEngine({ id: 'ndl-koten' } as never, () => ({
      recognizeImage: async () => ({ text: '', detections: [{ text: '甲乙丙丁', box: [1, 2, 3, 4] }] }),
    }) as unknown as OcrEngine)
    mockFetch(engines(), text, reply)
    const result = await new TongguLocalOcrEngine().recognizeImage(page)
    expect(result.detections.map((d) => d.box)).toEqual([[1, 2, 3, 4], null])
  })

  it.each([
    ['and says so', { ok: false, status: 422 }],
    ['and answers 200', ok({ width: 500, height: 400, lines: [line('系', 30), line('通志卷' + '三'.repeat(4000), 20)] })],
  ])('asks once more, smaller, when PaddleOCR-VL runs away %s', async (_name, runaway) => {
    const fn = mockFetch(
      engines(), text,
      runaway,
      ok({ width: 500, height: 400, lines: [line('甲乙丙丁', 20), line('戊巳庚辛', 10)] }),
    )
    const result = await new TongguLocalOcrEngine().recognizeImage(page)
    expect(fn).toHaveBeenCalledTimes(4)
    expect(result.detections.every((d) => d.box)).toBe(true)
  })

  it('still returns the text when nothing gives positions', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    mockFetch(engines(), text, new TypeError('Failed to fetch'))
    const result = await new TongguLocalOcrEngine().recognizeImage(page)
    expect(result.detections).toEqual([
      { text: '甲乙丙丁', box: null },
      { text: '戊己庚辛', box: null },
    ])
  })

  it('stops when the user cancels during the second reading', async () => {
    mockFetch(engines(), text, Object.assign(new Error('aborted'), { name: 'AbortError' }))
    await expect(new TongguLocalOcrEngine().recognizeImage(page)).rejects.toThrow(/aborted/)
  })
})
