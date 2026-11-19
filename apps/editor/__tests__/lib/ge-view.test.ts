import { describe, expect, it } from 'vitest'
import { geTileSource, hitsShape, signAt } from '@/lib/ge-view'
import type { GeLayer } from '@/lib/ge-profile'

describe('geTileSource', () => {
  it('tiles a whole IIIF image', () => {
    expect(geTileSource('https://x.org/iiif/abc/full/full/0/default.jpg')).toBe('https://x.org/iiif/abc/info.json')
    expect(geTileSource('https://x.org/iiif/abc/full/max/0/native.jpg')).toBe('https://x.org/iiif/abc/info.json')
  })
  it('loads a region or a reduced size as one picture, since sign coordinates are in its pixels', () => {
    const half = 'https://x.org/iiif/abc/0,0,1718,2400/full/0/default.jpg'
    expect(geTileSource(half)).toEqual({ type: 'image', url: half })
    const small = 'https://x.org/iiif/abc/full/1000,/0/default.jpg'
    expect(geTileSource(small)).toEqual({ type: 'image', url: small })
  })
  it('loads a plain image as a picture and keeps info.json', () => {
    expect(geTileSource('blob:abc')).toEqual({ type: 'image', url: 'blob:abc' })
    expect(geTileSource('https://x.org/a.jpg')).toEqual({ type: 'image', url: 'https://x.org/a.jpg' })
    expect(geTileSource('https://x.org/iiif/abc/info.json')).toBe('https://x.org/iiif/abc/info.json')
  })
})

describe('hit testing', () => {
  const layers: GeLayer[] = [
    {
      id: 'L_a',
      name: 'a',
      unlisted: false,
      signs: [
        { id: 'big', shape: { kind: 'rect', ulx: 0, uly: 0, lrx: 100, lry: 100 }, text: '', tags: [], notes: [] },
        { id: 'small', shape: { kind: 'polygon', points: [[10, 10], [30, 10], [30, 30], [10, 30]] }, text: '', tags: [], notes: [] },
        { id: 'line', shape: { kind: 'freehand', points: [[50, 50], [90, 50]] }, text: '', tags: [], notes: [] },
      ],
    },
    {
      id: 'L_b',
      name: 'b',
      unlisted: false,
      signs: [{ id: 'other', shape: { kind: 'rect', ulx: 200, uly: 200, lrx: 210, lry: 210 }, text: '', tags: [], notes: [] }],
    },
  ]
  const all = new Set(['L_a', 'L_b'])

  it('picks the smallest shape under the point', () => {
    expect(signAt(layers, all, 20, 20, 3)?.id).toBe('small')
    expect(signAt(layers, all, 70, 70, 3)?.id).toBe('big')
    expect(signAt(layers, all, 70, 51, 3)?.id).toBe('line')
  })
  it('skips hidden layers and misses', () => {
    expect(signAt(layers, new Set(['L_a']), 205, 205, 3)).toBeNull()
    expect(signAt(layers, all, 205, 205, 3)?.id).toBe('other')
    expect(signAt(layers, all, 500, 500, 3)).toBeNull()
  })
  it('treats a polyline as a line, not an area', () => {
    const s = { kind: 'polyline' as const, points: [[0, 0], [10, 0], [10, 10]] as [number, number][] }
    expect(hitsShape(s, 5, 5, 1)).toBe(false)
    expect(hitsShape(s, 5, 0.5, 1)).toBe(true)
  })
})
