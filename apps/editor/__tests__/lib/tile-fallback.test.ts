import { tileFallbackSource } from '@/lib/tile-fallback'
import { buildTileSource } from '@/lib/bundle'
import { geTileSource } from '@/lib/ge-view'

const iiif = 'https://img.example.org/iiif/abc/full/full/0/default.jpg'

describe('tileFallbackSource', () => {
  it('a IIIF-looking URL turned into info.json falls back to the original URL as a plain image', () => {
    expect(tileFallbackSource(iiif, buildTileSource(iiif, new Map()))).toEqual({ type: 'image', url: iiif })
    expect(tileFallbackSource(iiif, geTileSource(iiif))).toEqual({ type: 'image', url: iiif })
  })
  it('plain images open directly and have nothing to retry', () => {
    for (const u of ['https://img.example.org/p/001.jpg', 'https://img.example.org/p/001.png']) {
      expect(buildTileSource(u, new Map())).toEqual({ type: 'image', url: u })
      expect(geTileSource(u)).toEqual({ type: 'image', url: u })
      expect(tileFallbackSource(u, buildTileSource(u, new Map()))).toBeNull()
      expect(tileFallbackSource(u, geTileSource(u))).toBeNull()
    }
  })
  it('an info.json the author gave is not retried as an image; nothing without a URL', () => {
    const info = 'https://img.example.org/iiif/abc/info.json'
    expect(tileFallbackSource(info, info)).toBeNull()
    expect(tileFallbackSource(undefined, info)).toBeNull()
    expect(tileFallbackSource(iiif, undefined)).toBeNull()
  })
})
