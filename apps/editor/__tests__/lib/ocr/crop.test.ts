import { cropZone, scaleBoxToDeclared, type CropContext } from '@/lib/ocr/crop'
import type { TEIZone } from '@tei-iiif-editor/shared-types'

// --- fake Image -------------------------------------------------------------
// Records the requested src and fires onload synchronously with given natural
// dimensions, so cropZone resolves without a real network/decode.

let lastImageSrc = ''
let naturalSize = { width: 0, height: 0 }

class FakeImage {
  crossOrigin = ''
  onload: (() => void) | null = null
  onerror: (() => void) | null = null
  naturalWidth = 0
  naturalHeight = 0
  set src(value: string) {
    lastImageSrc = value
    this.naturalWidth = naturalSize.width
    this.naturalHeight = naturalSize.height
    queueMicrotask(() => this.onload && this.onload())
  }
}

// --- shared canvas context spy ---------------------------------------------
const drawImage = jest.fn()

beforeAll(() => {
  ;(global as unknown as { Image: unknown }).Image = FakeImage as unknown
  HTMLCanvasElement.prototype.getContext = jest.fn(
    () => ({ drawImage }) as unknown as CanvasRenderingContext2D,
  ) as unknown as HTMLCanvasElement['getContext']
})

beforeEach(() => {
  drawImage.mockClear()
  lastImageSrc = ''
  naturalSize = { width: 0, height: 0 }
})

const zone: TEIZone = { id: 'z1', ulx: 60, uly: 76, lrx: 460, lry: 110 }

describe('cropZone — IIIF region path', () => {
  it('requests the region URL from the service and draws it', async () => {
    naturalSize = { width: 400, height: 34 }
    const ctx: CropContext = {
      graphicUrl:
        'https://dl.ndl.go.jp/api/iiif/2585164/R0000005/full/full/0/default.jpg',
      imageSources: new Map(),
    }
    const result = await cropZone(zone, ctx)

    // Cross-origin IIIF region is loaded through the same-origin proxy so the
    // canvas stays CORS-clean even when the image server omits CORS headers.
    expect(lastImageSrc).toBe(
      '/api/iiif-proxy?url=' +
        encodeURIComponent(
          'https://dl.ndl.go.jp/api/iiif/2585164/R0000005/60,76,400,34/full/0/default.jpg',
        ),
    )
    expect(result.scale).toEqual({ x: 1, y: 1 })
    expect(result.canvas.width).toBe(400)
    expect(result.canvas.height).toBe(34)
    expect(drawImage).toHaveBeenCalledTimes(1)
  })
})

describe('cropZone — canvas crop path', () => {
  it('loads the full image and crops the zone, scaling by natural/declared', async () => {
    // Declared 640px wide, natural 1280 → 2× scale.
    naturalSize = { width: 1280, height: 1760 }
    const ctx: CropContext = {
      graphicUrl: 'images/f1.png',
      imageSources: new Map(),
      graphicWidth: '640px',
      graphicHeight: '880px',
    }
    const result = await cropZone(zone, ctx)

    expect(lastImageSrc).toBe('images/f1.png')
    expect(result.scale).toEqual({ x: 2, y: 2 })
    // source rect = zone * scale; dest size = source size
    const args = drawImage.mock.calls[0]
    expect(args.slice(1)).toEqual([120, 152, 800, 68, 0, 0, 800, 68])
  })

  it('defaults scale to 1 when no declared size is given', async () => {
    naturalSize = { width: 640, height: 880 }
    const ctx: CropContext = { graphicUrl: 'images/f1.png', imageSources: new Map() }
    const result = await cropZone(zone, ctx)
    expect(result.scale).toEqual({ x: 1, y: 1 })
  })

  it('throws for a zero-area zone', async () => {
    const bad: TEIZone = { id: 'z', ulx: 10, uly: 10, lrx: 10, lry: 20 }
    await expect(
      cropZone(bad, { graphicUrl: 'images/f1.png', imageSources: new Map() }),
    ).rejects.toThrow(/no area/)
  })
})

describe('scaleBoxToDeclared', () => {
  it('scales a natural-px box back to declared px', () => {
    expect(
      scaleBoxToDeclared([100, 200, 50, 60], { width: 1280, height: 1760 }, { width: 640, height: 880 }),
    ).toEqual([50, 100, 25, 30])
  })
})
