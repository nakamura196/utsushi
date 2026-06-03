import { NDLKotenOCR } from '@nakamura196/ndl-koten-ocr-web'
import { NdlKotenOcrEngine, extractDetections } from '@/lib/ocr/engines/ndl-koten'

describe('extractDetections', () => {
  it('maps the json.document.image.text shape to [x,y,w,h] detections', () => {
    const result = extractDetections({
      text: 'あ\nい',
      json: {
        document: {
          image: {
            text: [
              { x: 10, y: 20, width: 30, height: 40, text: 'あ', confidence: 0.9 },
            ],
          },
        },
      },
    })
    expect(result.text).toBe('あ\nい')
    expect(result.detections).toEqual([
      { box: [10, 20, 30, 40], text: 'あ', score: 0.9 },
    ])
  })

  it('falls back to the raw detections array', () => {
    const result = extractDetections({
      text: 'x',
      detections: [{ box: [1, 2, 3, 4], text: 'x', confidence: 0.5 }],
    })
    expect(result.detections).toEqual([{ box: [1, 2, 3, 4], text: 'x', score: 0.5 }])
  })

  it('derives text from detections when no text field is present', () => {
    const result = extractDetections({
      detections: [
        { box: [0, 0, 1, 1], text: 'a' },
        { box: [0, 1, 1, 1], text: 'b' },
      ],
    })
    expect(result.text).toBe('a\nb')
  })
})

describe('NdlKotenOcrEngine (with mocked package)', () => {
  it('exposes ndl-koten metadata', () => {
    const engine = new NdlKotenOcrEngine()
    expect(engine.meta.id).toBe('ndl-koten')
    expect(engine.meta.modelLoad).toEqual({ kind: 'public-assets', basePath: '/models/' })
  })

  it('recognises an image and maps the canned result', async () => {
    const engine = new NdlKotenOcrEngine()
    const canvas = document.createElement('canvas')
    const result = await engine.recognizeImage(canvas, { imageName: 'p1' })
    expect(result.text).toBe('あ\nい')
    expect(result.detections).toHaveLength(2)
    expect(result.detections[0].box).toEqual([10, 20, 30, 30])
  })

  it('per-zone OCR recognises the crop as a single line (recognition-only)', async () => {
    const engine = new NdlKotenOcrEngine()
    const canvas = document.createElement('canvas')
    const result = await engine.recognizeRegion(canvas)
    // Uses PARSEQ.read() (no layout detection), so we get the line text and no
    // detection boxes — unlike full-page OCR which runs the whole pipeline.
    expect(result.text).toBe('あいう')
    expect(result.detections).toEqual([])
  })

  it('initialises only once across multiple recognitions', async () => {
    const initSpy = jest.spyOn(NDLKotenOCR.prototype, 'init')
    initSpy.mockClear()
    const engine = new NdlKotenOcrEngine()
    const canvas = document.createElement('canvas')
    await engine.recognizeImage(canvas)
    await engine.recognizeRegion(canvas)
    expect(initSpy).toHaveBeenCalledTimes(1)
    initSpy.mockRestore()
  })
})
