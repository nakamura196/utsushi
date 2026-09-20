import * as tesseract from 'tesseract.js'
import { TesseractEngine, mapPage } from '@/lib/ocr/engines/tesseract'

const tesseractMock = tesseract as unknown as {
  __mocks: { terminate: jest.Mock; recognize: jest.Mock }
}

describe('mapPage', () => {
  it('maps block→paragraph→line bboxes to [x,y,w,h] detections, normalising score', () => {
    const result = mapPage({
      text: 'hi',
      blocks: [
        {
          paragraphs: [
            { lines: [{ text: 'hi', bbox: { x0: 1, y0: 2, x1: 41, y1: 22 }, confidence: 88 }] },
          ],
        },
      ],
    })
    expect(result.text).toBe('hi')
    expect(result.detections).toEqual([{ box: [1, 2, 40, 20], text: 'hi', score: 0.88 }])
  })

  it('skips empty lines and tolerates missing blocks/text', () => {
    expect(mapPage({})).toEqual({ text: '', detections: [], raw: {} })
    const withEmpty = mapPage({
      text: 't',
      blocks: [{ paragraphs: [{ lines: [{ text: '   ', bbox: { x0: 0, y0: 0, x1: 1, y1: 1 } }] }] }],
    })
    expect(withEmpty.detections).toEqual([])
  })
})

describe('TesseractEngine (with mocked package)', () => {
  it('exposes tesseract metadata', () => {
    const engine = new TesseractEngine()
    expect(engine.meta.id).toBe('tesseract')
    expect(engine.meta.modelLoad).toEqual({ kind: 'cdn-worker' })
  })

  it('recognises and maps the canned worker data (line-level)', async () => {
    const engine = new TesseractEngine()
    const canvas = document.createElement('canvas')
    const result = await engine.recognizeImage(canvas)
    expect(result.text).toBe('hello world\nsecond line')
    expect(result.detections).toHaveLength(2)
    expect(result.detections[0]).toEqual({ box: [1, 2, 94, 20], text: 'hello world', score: 0.88 })
  })

  it('terminates the worker on dispose', async () => {
    tesseractMock.__mocks.terminate.mockClear()
    const engine = new TesseractEngine()
    await engine.recognizeImage(document.createElement('canvas'))
    await engine.dispose()
    expect(tesseractMock.__mocks.terminate).toHaveBeenCalledTimes(1)
  })
})

describe('engine registration', () => {
  it('registers the built-in engines', () => {
    jest.isolateModules(() => {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      require('@/lib/ocr/engines')
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const { listEngines } = require('@/lib/ocr/registry')
      expect(listEngines().map((m: { id: string }) => m.id).sort()).toEqual([
        'ndl-koten',
        'paddle-local',
        'tesseract',
      ])
    })
  })
})
