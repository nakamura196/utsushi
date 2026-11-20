import { fetchManifest } from '@/lib/page-image'

const manifest = {
  '@context': 'http://iiif.io/api/presentation/2/context.json',
  '@id': 'https://lib.example/m',
  label: 'Ms. 1',
  sequences: [
    {
      canvases: [
        {
          '@id': 'https://lib.example/c1',
          label: 'f. 1',
          width: 100,
          height: 200,
          images: [{ resource: { '@id': 'https://img.example/1/full/full/0/default.jpg', width: 100, height: 200 } }],
        },
      ],
    },
  ],
}

// vitest.setup.js replaces Response with a stub that has no `ok`, so answer with the bare minimum.
const json = (body: unknown, status = 200) => ({ ok: status < 300, status, json: async () => body })

const realFetch = global.fetch
afterEach(() => {
  global.fetch = realFetch
})

describe('fetchManifest', () => {
  it('reads the manifest directly when the holder allows it', async () => {
    const f = vi.fn(async () => json(manifest))
    global.fetch = f as unknown as typeof fetch
    expect((await fetchManifest('https://lib.example/m')).label).toBe('Ms. 1')
    expect(f).toHaveBeenCalledTimes(1)
  })

  it('falls back to our server when the browser refuses the response (CORS)', async () => {
    const f = vi.fn(async (u: string) => {
      if (u.startsWith('https://')) throw new TypeError('Failed to fetch')
      return json(manifest)
    })
    global.fetch = f as unknown as typeof fetch
    const m = await fetchManifest('https://lib.example/m')
    expect(m.canvases).toHaveLength(1)
    expect(f.mock.calls[1][0]).toBe(`/api/iiif-manifest?url=${encodeURIComponent('https://lib.example/m')}`)
  })

  it('says so when the fallback finds no IIIF manifest', async () => {
    global.fetch = vi.fn(async (u: string) => {
      if (u.startsWith('https://')) throw new TypeError('Failed to fetch')
      return json({ error: 'Upstream is not a IIIF manifest' }, 415)
    }) as unknown as typeof fetch
    await expect(fetchManifest('https://lib.example/m')).rejects.toThrow('not a IIIF manifest')
  })
})
