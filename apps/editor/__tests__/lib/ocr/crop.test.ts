import {
  cropZone,
  loadRegionImage,
  pageImageUrl,
  regionBoxToDeclared,
  scaleBoxToDeclared,
  resolveTargetSpace,
  type CropContext,
} from '@/lib/ocr/crop'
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

describe('resolveTargetSpace (full-page OCR coordinate space)', () => {
  const natural = { width: 8000, height: 6011 }
  const iiifFull = { width: 10328, height: 7760 }

  it('uses the declared <graphic width/height> when present', () => {
    expect(
      resolveTargetSpace({ graphicWidth: '640px', graphicHeight: '880px' }, natural, iiifFull),
    ).toEqual({ width: 640, height: 880 })
  })

  it('falls back to the IIIF full size when the graphic has no dimensions', () => {
    // Regression for the misalignment bug: the IIIF server downscaled full/full
    // to 8000px, but zones live in the info.json full space (10328px). Without
    // this, detections were scaled natural→natural (factor 1) and shrank.
    expect(resolveTargetSpace({}, natural, iiifFull)).toEqual(iiifFull)
  })

  it('falls back to the loaded raster size when neither is available', () => {
    expect(resolveTargetSpace({}, natural, null)).toEqual(natural)
  })

  it('scales a detection from the downscaled raster up into the zone space', () => {
    // A box found in the 8000px raster must land in the 10328px zone space.
    const target = resolveTargetSpace({}, natural, iiifFull)
    const [x, y, w, h] = scaleBoxToDeclared([4000, 3000, 500, 400], natural, target)
    expect(Math.round(x)).toBe(5164) // 4000 * 10328/8000
    expect(Math.round(y)).toBe(3873) // 3000 * 7760/6011
    expect(Math.round(w)).toBe(646)
    expect(Math.round(h)).toBe(516)
  })
})

describe('pageImageUrl (full-page OCR source)', () => {
  const base = 'https://iiif.example.org/iiif/page1'
  const ctx = (graphicUrl: string): CropContext => ({ graphicUrl, imageSources: new Map() })
  function mockInfo(width: number, height: number) {
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ width, height }),
    }) as unknown as typeof fetch
  }

  it('asks a IIIF server for a downscaled page when full/full is large', async () => {
    mockInfo(10328, 7760)
    await expect(pageImageUrl(ctx(`${base}/full/full/0/default.jpg`))).resolves.toBe(
      `${base}/full/2400,/0/default.jpg`,
    )
  })

  it('caps the height of a portrait page', async () => {
    mockInfo(3000, 6000)
    await expect(pageImageUrl(ctx(`${base}/full/max/0/default.jpg`))).resolves.toBe(
      `${base}/full/1200,/0/default.jpg`,
    )
  })

  it('keeps a small IIIF page as authored', async () => {
    mockInfo(1600, 1200)
    const url = `${base}/full/full/0/default.jpg`
    await expect(pageImageUrl(ctx(url))).resolves.toBe(url)
  })

  it('turns an info.json graphic into an image request', async () => {
    global.fetch = jest.fn().mockResolvedValue({ ok: false }) as unknown as typeof fetch
    await expect(pageImageUrl(ctx(`${base}/info.json`))).resolves.toBe(
      `${base}/full/max/0/default.jpg`,
    )
  })

  it('leaves a plain image alone', async () => {
    const fetchMock = jest.fn()
    global.fetch = fetchMock as unknown as typeof fetch
    await expect(pageImageUrl(ctx('https://example.org/page.jpg'))).resolves.toBe(
      'https://example.org/page.jpg',
    )
    expect(fetchMock).not.toHaveBeenCalled()
  })
})

describe('loadRegionImage (page OCR inside one range)', () => {
  const base = 'https://iiif.example.org/iiif/page1'

  it('asks a IIIF server for a large range at most PAGE_OCR_MAX_EDGE wide', async () => {
    naturalSize = { width: 2400, height: 1800 }
    const range: TEIZone = { id: 'r', ulx: 1000, uly: 500, lrx: 9000, lry: 6500 }
    const { region } = await loadRegionImage(range, {
      graphicUrl: `${base}/full/full/0/default.jpg`,
      imageSources: new Map(),
    })
    expect(lastImageSrc).toBe(`${base}/1000,500,8000,6000/2400,/0/default.jpg`)
    expect(region).toEqual({ x: 1000, y: 500, width: 8000, height: 6000 })
  })

  it('asks for a small range at full size', async () => {
    naturalSize = { width: 800, height: 600 }
    const range: TEIZone = { id: 'r', ulx: 10, uly: 20, lrx: 810, lry: 620 }
    await loadRegionImage(range, { graphicUrl: `${base}/info.json`, imageSources: new Map() })
    expect(lastImageSrc).toBe(`${base}/10,20,800,600/full/0/default.jpg`)
  })

  it('rejects a range with no area', async () => {
    const range: TEIZone = { id: 'r', ulx: 10, uly: 10, lrx: 10, lry: 50 }
    await expect(
      loadRegionImage(range, { graphicUrl: `${base}/info.json`, imageSources: new Map() }),
    ).rejects.toThrow('Zone has no area')
  })
})

describe('regionBoxToDeclared', () => {
  it('scales from the range image and shifts by the range corner', () => {
    // An 8000x6000 range fetched at 2400x1800: factor 10/3.
    const box = regionBoxToDeclared(
      [240, 180, 30, 60],
      { width: 2400, height: 1800 },
      { x: 1000, y: 500, width: 8000, height: 6000 },
    )
    expect(box.map(Math.round)).toEqual([1800, 1100, 100, 200])
  })
})
