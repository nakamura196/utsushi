import { renderHook, act } from '@testing-library/react'
import { vi, describe, it, expect, beforeEach } from 'vitest'
import { useOcr } from '@/lib/ocr/useOcr'
import * as registry from '@/lib/ocr/registry'
import * as crop from '@/lib/ocr/crop'
import type { TEIZone } from '@tei-iiif-editor/shared-types'

describe('useOcr.recognizeZones (#27)', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
    localStorage.clear()
  })

  it('loads the page image once, recognizes each valid zone in order, and keeps original zone coordinates', async () => {
    const fakeImg = { naturalWidth: 1000, naturalHeight: 800, width: 1000, height: 800 } as HTMLImageElement
    const loadSpy = vi.spyOn(crop, 'loadPageImage').mockResolvedValue(fakeImg)
    const cropSpy = vi.spyOn(crop, 'cropZoneFromImage').mockImplementation(() => document.createElement('canvas'))
    const recognizeRegion = vi.fn()
      .mockResolvedValueOnce({ text: '  一行目  ', detections: [] })
      .mockResolvedValueOnce({ text: '二行目', detections: [] })
    vi.spyOn(registry, 'getEngine').mockReturnValue({
      meta: { id: 'mock', labelKey: 'engines.ndlKoten', scripts: [], modelLoad: { kind: 'none' } },
      init: vi.fn(),
      recognizeImage: vi.fn(),
      recognizeRegion,
    })

    const zones: TEIZone[] = [
      { id: 'z1', ulx: 100, uly: 50, lrx: 150, lry: 450 },
      { id: 'bad', ulx: 10, uly: 10, lrx: 10, lry: 50 }, // zero-width -> skipped
      { id: 'z2', ulx: 20, uly: 60, lrx: 70, lry: 460 },
    ]

    const { result } = renderHook(() => useOcr())
    let ocrRes: Awaited<ReturnType<typeof result.current.recognizeZones>> | undefined
    await act(async () => {
      ocrRes = await result.current.recognizeZones(zones, {
        graphicUrl: 'page1.jpg',
        imageSources: new Map(),
        graphicWidth: '1000px',
        graphicHeight: '800px',
      })
    })

    expect(loadSpy).toHaveBeenCalledTimes(1)
    expect(cropSpy).toHaveBeenCalledTimes(2)
    expect(recognizeRegion).toHaveBeenCalledTimes(2)
    expect(ocrRes?.text).toBe('一行目\n二行目')
    expect(ocrRes?.detections).toEqual([
      { box: [100, 50, 50, 400], text: '一行目' },
      { box: [20, 60, 50, 400], text: '二行目' },
    ])
  })
})
