import {
  registerEngine,
  listEngines,
  getEngine,
  hasEngine,
  __clearEnginesForTests,
} from '@/lib/ocr/registry'
import type { OcrEngine, OcrEngineMeta } from '@/lib/ocr/types'

function fakeMeta(id: string): OcrEngineMeta {
  return { id, labelKey: `Ocr.engines.${id}`, scripts: ['ja'], modelLoad: { kind: 'none' } }
}

function fakeEngine(meta: OcrEngineMeta): OcrEngine {
  return {
    meta,
    init: jest.fn(async () => {}),
    recognizeRegion: jest.fn(async () => ({ text: '', detections: [] })),
    recognizeImage: jest.fn(async () => ({ text: '', detections: [] })),
  }
}

beforeEach(() => {
  __clearEnginesForTests()
})

describe('OCR engine registry', () => {
  it('lists registered engines in registration order', () => {
    registerEngine(fakeMeta('a'), () => fakeEngine(fakeMeta('a')))
    registerEngine(fakeMeta('b'), () => fakeEngine(fakeMeta('b')))
    expect(listEngines().map((m) => m.id)).toEqual(['a', 'b'])
  })

  it('reports membership with hasEngine', () => {
    expect(hasEngine('a')).toBe(false)
    registerEngine(fakeMeta('a'), () => fakeEngine(fakeMeta('a')))
    expect(hasEngine('a')).toBe(true)
  })

  it('memoises the instance and only constructs it once (lazily)', () => {
    const factory = jest.fn(() => fakeEngine(fakeMeta('a')))
    registerEngine(fakeMeta('a'), factory)
    expect(factory).not.toHaveBeenCalled() // lazy: not built at registration

    const first = getEngine('a')
    const second = getEngine('a')
    expect(first).toBe(second)
    expect(factory).toHaveBeenCalledTimes(1)
  })

  it('throws for an unknown engine id', () => {
    expect(() => getEngine('nope')).toThrow(/Unknown OCR engine: nope/)
  })

  it('re-registering replaces the entry and drops the cached instance', () => {
    const firstFactory = jest.fn(() => fakeEngine(fakeMeta('a')))
    registerEngine(fakeMeta('a'), firstFactory)
    getEngine('a')
    expect(firstFactory).toHaveBeenCalledTimes(1)

    const secondFactory = jest.fn(() => fakeEngine(fakeMeta('a')))
    registerEngine(fakeMeta('a'), secondFactory)
    getEngine('a')
    expect(secondFactory).toHaveBeenCalledTimes(1)
    expect(listEngines()).toHaveLength(1)
  })
})
