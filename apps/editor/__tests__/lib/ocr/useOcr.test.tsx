import { renderHook, act, waitFor } from '@testing-library/react'
import { useOcr } from '@/lib/ocr/useOcr'
import type { CropContext } from '@/lib/ocr/crop'
import type { TEIZone } from '@tei-iiif-editor/shared-types'

// Stub image loading: cropZone/loadPageImage use `new Image()`.
class FakeImage {
  crossOrigin = ''
  onload: (() => void) | null = null
  onerror: (() => void) | null = null
  naturalWidth = 640
  naturalHeight = 880
  set src(_v: string) {
    queueMicrotask(() => this.onload && this.onload())
  }
}

beforeAll(() => {
  ;(global as unknown as { Image: unknown }).Image = FakeImage
})

beforeEach(() => {
  window.localStorage.clear()
})

const ctx: CropContext = {
  graphicUrl: 'images/f1.png',
  imageSources: new Map(),
  graphicWidth: '640px',
  graphicHeight: '880px',
}
const zone: TEIZone = { id: 'z1', ulx: 10, uly: 10, lrx: 110, lry: 40 }

describe('useOcr', () => {
  it('lists the built-in engines and defaults to the first', () => {
    const { result } = renderHook(() => useOcr())
    expect(result.current.engines.map((e) => e.id)).toEqual(
      expect.arrayContaining(['ndl-koten', 'tesseract']),
    )
    expect(result.current.engineId).toBe(result.current.engines[0].id)
  })

  it('persists the selected engine to localStorage', () => {
    const { result } = renderHook(() => useOcr())
    act(() => result.current.setEngineId('tesseract'))
    expect(result.current.engineId).toBe('tesseract')
    expect(window.localStorage.getItem('ocr.engineId')).toBe('tesseract')

    // A fresh hook reads the stored value.
    const { result: again } = renderHook(() => useOcr())
    expect(again.current.engineId).toBe('tesseract')
  })

  it('persists how lines are cut, and ignores a broken stored value', () => {
    const { result } = renderHook(() => useOcr())
    expect(result.current.layout).toEqual({ glosses: true, spaces: 'ignore' })
    act(() => result.current.setLayout({ glosses: false, spaces: 'split' }))
    expect(renderHook(() => useOcr()).result.current.layout).toEqual({ glosses: false, spaces: 'split' })

    window.localStorage.setItem('ocr.layout', '{"glosses":1,"spaces":"x"}')
    expect(renderHook(() => useOcr()).result.current.layout).toEqual({ glosses: true, spaces: 'ignore' })
  })

  it('recognizeZone recognises the crop as a single line (recognition-only)', async () => {
    const { result } = renderHook(() => useOcr())
    act(() => result.current.setEngineId('ndl-koten'))
    let text = ''
    await act(async () => {
      const res = await result.current.recognizeZone(zone, ctx)
      text = res.text
    })
    // ndl-koten per-zone uses PARSEQ.read() (mock returns this single line),
    // not the full-page pipeline.
    expect(text).toBe('あいう')
    await waitFor(() => expect(result.current.status).toBe('idle'))
  })

  it('recognizePage scales detection boxes back to declared px', async () => {
    const { result } = renderHook(() => useOcr())
    act(() => result.current.setEngineId('tesseract'))
    // Natural 640x880 == declared 640x880 → scale 1; boxes pass through.
    let boxes: (number[] | null)[] = []
    await act(async () => {
      const res = await result.current.recognizePage(ctx)
      boxes = res.detections.map((d) => d.box)
    })
    // First line bbox from the tesseract mock: {x0:1,y0:2,x1:95,y1:22}.
    expect(boxes[0]).toEqual([1, 2, 94, 20])
  })

  it('recognizePage with a range maps boxes into the page', async () => {
    const { result } = renderHook(() => useOcr())
    act(() => result.current.setEngineId('tesseract'))
    // A plain image: the range is cropped at natural == declared size, so the
    // tesseract mock's first box {x0:1,y0:2,x1:95,y1:22} is only shifted.
    const range: TEIZone = { id: 'r', ulx: 100, uly: 200, lrx: 400, lry: 600 }
    let boxes: (number[] | null)[] = []
    await act(async () => {
      const res = await result.current.recognizePage(ctx, undefined, range)
      boxes = res.detections.map((d) => d.box)
    })
    expect(boxes[0]).toEqual([101, 202, 94, 20])
  })

  it('sets error status when cropping fails', async () => {
    const { result } = renderHook(() => useOcr())
    const bad: TEIZone = { id: 'z', ulx: 10, uly: 10, lrx: 10, lry: 10 } // zero area
    await act(async () => {
      await expect(result.current.recognizeZone(bad, ctx)).rejects.toThrow()
    })
    expect(result.current.status).toBe('error')
    expect(result.current.error).toBeTruthy()
  })
})
