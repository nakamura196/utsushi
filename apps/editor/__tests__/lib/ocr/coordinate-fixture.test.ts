import { readFileSync } from 'fs'
import { join } from 'path'
import { parseTEIXML } from '@/lib/tei-parser'
import { materializeLinesForZones } from '@/lib/ocr/apply'
import { resolveTargetSpace, scaleBoxToDeclared } from '@/lib/ocr/crop'

// Real zones-only IIIF document (page 1). Guards the full-page OCR coordinate
// handling against the misalignment we hit on large IIIF images.
const xml = readFileSync(
  join(process.cwd(), '__tests__/fixtures/urenja-001-01.xml'),
  'utf-8',
)

// Captured from the live service 2026-06-03: info.json reports the full size,
// but the server serves `full/full` downscaled to 8000px wide.
const IIIF_FULL = { width: 10328, height: 7760 }
const SERVED_RASTER = { width: 8000, height: 6011 }

describe('urenja 001-01 fixture (zones-only IIIF document)', () => {
  it('parses the page-1 zones with their pixel rectangles', async () => {
    const doc = await parseTEIXML(xml)
    const page = doc.pages[0]
    expect(page.zones).toHaveLength(6)
    expect(page.graphic?.url).toContain('full/full/0/default.jpg')
    // No declared <graphic width/height>: the OCR coordinate path must fall back
    // to the IIIF full size rather than the (downscaled) raster.
    expect(page.graphic?.width).toBeFalsy()
    const z0 = page.zones[0]
    expect([z0.ulx, z0.uly, z0.lrx, z0.lry]).toEqual([3726, 542, 4319, 3149])
  })

  it('materializes one empty line per zone (unified model)', async () => {
    const doc = await parseTEIXML(xml)
    expect(doc.pages[0].lines).toHaveLength(0)
    const next = materializeLinesForZones(doc)
    expect(next.pages[0].lines).toHaveLength(6)
    expect(
      next.pages[0].lines.every(
        (l) => l.text === '' && l.corresp.startsWith('#zone-0-'),
      ),
    ).toBe(true)
  })

  it('maps a detection from the downscaled raster back onto the zone', async () => {
    const doc = await parseTEIXML(xml)
    const z = doc.pages[0].zones[0] // 3726,542 .. 4319,3149 in IIIF full space
    const zoneBox: [number, number, number, number] = [
      z.ulx,
      z.uly,
      z.lrx - z.ulx,
      z.lry - z.uly,
    ]
    // The engine OCRs the 8000px raster, so it reports the zone scaled down:
    const onRaster: [number, number, number, number] = [
      (zoneBox[0] * SERVED_RASTER.width) / IIIF_FULL.width,
      (zoneBox[1] * SERVED_RASTER.height) / IIIF_FULL.height,
      (zoneBox[2] * SERVED_RASTER.width) / IIIF_FULL.width,
      (zoneBox[3] * SERVED_RASTER.height) / IIIF_FULL.height,
    ]
    // Graphic has no declared size → target space is the IIIF full size.
    const target = resolveTargetSpace({}, SERVED_RASTER, IIIF_FULL)
    expect(target).toEqual(IIIF_FULL)
    const back = scaleBoxToDeclared(onRaster, SERVED_RASTER, target)
    // Round-trips back onto the original zone (within sub-pixel rounding).
    back.forEach((v, i) => expect(Math.round(v)).toBe(Math.round(zoneBox[i])))
  })
})
