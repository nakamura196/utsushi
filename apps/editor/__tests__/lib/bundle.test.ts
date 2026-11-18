import type { Mock } from 'vitest'
import JSZip from 'jszip'
import {
  buildTileSource,
  resolveImageUrl,
  revokeImageSources,
  isFolderPickerSupported,
  openZipBundle,
  openFolderBundle,
  writeBundleTEI,
  isIIIFImageApi,
  iiifServiceBase,
  buildRegionUrl,
  type FSDirHandle,
} from '@/lib/bundle'

const IIIF_REQUEST =
  'https://dl.ndl.go.jp/api/iiif/2585164/R0000005/full/full/0/default.jpg'
const IIIF_BASE = 'https://dl.ndl.go.jp/api/iiif/2585164/R0000005'

const TEI_XML =
  '<?xml version="1.0" encoding="UTF-8"?>\n<TEI xmlns="http://www.tei-c.org/ns/1.0"></TEI>\n'

// jsdom does not implement object URLs — stub them so the bundle loaders run.
beforeAll(() => {
  let counter = 0
  global.URL.createObjectURL = vi.fn(() => `blob:mock/${counter++}`)
  global.URL.revokeObjectURL = vi.fn()
})

beforeEach(() => {
  ;(global.URL.createObjectURL as Mock).mockClear()
  ;(global.URL.revokeObjectURL as Mock).mockClear()
})

// --- resolveImageUrl --------------------------------------------------------

describe('resolveImageUrl', () => {
  it('passes through absolute http(s) / blob / data URLs unchanged', () => {
    const map = new Map<string, string>()
    expect(resolveImageUrl('https://example.org/a.jpg', map)).toBe(
      'https://example.org/a.jpg',
    )
    expect(resolveImageUrl('blob:abc', map)).toBe('blob:abc')
    expect(resolveImageUrl('data:image/png;base64,AAAA', map)).toBe(
      'data:image/png;base64,AAAA',
    )
  })

  it('resolves a bundle-relative path to its object URL', () => {
    const map = new Map([['images/f1.png', 'blob:mock/1']])
    expect(resolveImageUrl('images/f1.png', map)).toBe('blob:mock/1')
  })

  it('strips a leading "./" before lookup', () => {
    const map = new Map([['images/f1.png', 'blob:mock/1']])
    expect(resolveImageUrl('./images/f1.png', map)).toBe('blob:mock/1')
  })

  it('falls back to a basename match', () => {
    const map = new Map([['f1.png', 'blob:mock/9']])
    expect(resolveImageUrl('images/f1.png', map)).toBe('blob:mock/9')
  })

  it('returns the raw url when nothing matches', () => {
    expect(resolveImageUrl('images/missing.png', new Map())).toBe(
      'images/missing.png',
    )
  })
})

// --- buildTileSource --------------------------------------------------------

describe('buildTileSource', () => {
  const empty = new Map<string, string>()

  it('returns undefined for an empty url', () => {
    expect(buildTileSource(undefined, empty)).toBeUndefined()
    expect(buildTileSource('', empty)).toBeUndefined()
  })

  it('converts a IIIF Image API URL to its info.json', () => {
    expect(
      buildTileSource(
        'https://dl.ndl.go.jp/api/iiif/2585164/R0000005/full/full/0/default.jpg',
        empty,
      ),
    ).toBe('https://dl.ndl.go.jp/api/iiif/2585164/R0000005/info.json')
  })

  it('passes an info.json descriptor through as a string source', () => {
    expect(buildTileSource('https://example.org/iiif/abc/info.json', empty)).toBe(
      'https://example.org/iiif/abc/info.json',
    )
  })

  it('passes a .dzi descriptor through as a string source', () => {
    expect(buildTileSource('https://example.org/tiles/page.dzi', empty)).toBe(
      'https://example.org/tiles/page.dzi',
    )
  })

  it('treats a plain http image as a simple (non-tiled) image source', () => {
    expect(buildTileSource('https://example.org/scan.png', empty)).toEqual({
      type: 'image',
      url: 'https://example.org/scan.png',
    })
  })

  it('resolves a bundle-relative image to a simple image source', () => {
    const map = new Map([['images/f1.png', 'blob:mock/1']])
    expect(buildTileSource('images/f1.png', map)).toEqual({
      type: 'image',
      url: 'blob:mock/1',
    })
  })

  it('treats a blob URL as a simple image source', () => {
    expect(buildTileSource('blob:mock/5', empty)).toEqual({
      type: 'image',
      url: 'blob:mock/5',
    })
  })

  it('falls back to a string source for an extensionless URL', () => {
    expect(buildTileSource('https://example.org/iiif/abc', empty)).toBe(
      'https://example.org/iiif/abc',
    )
  })
})

// --- IIIF Image API helpers -------------------------------------------------

describe('isIIIFImageApi', () => {
  it('recognises a IIIF Image API request URL', () => {
    expect(isIIIFImageApi(IIIF_REQUEST)).toBe(true)
    expect(
      isIIIFImageApi(
        'https://iiif.io/api/image/3.0/example/reference/x/full/max/0/default.jpg',
      ),
    ).toBe(true)
  })

  it('rejects non-IIIF URLs', () => {
    expect(isIIIFImageApi('https://example.org/images/f1.png')).toBe(false)
    expect(isIIIFImageApi('images/f1.png')).toBe(false)
    expect(isIIIFImageApi(`${IIIF_BASE}/info.json`)).toBe(false)
  })
})

describe('iiifServiceBase', () => {
  it('strips the image request suffix to the service identifier', () => {
    expect(iiifServiceBase(IIIF_REQUEST)).toBe(IIIF_BASE)
  })

  it('strips an info.json suffix to the service identifier', () => {
    expect(iiifServiceBase(`${IIIF_BASE}/info.json`)).toBe(IIIF_BASE)
  })

  it('returns null for a plain image url', () => {
    expect(iiifServiceBase('https://example.org/images/f1.png')).toBeNull()
    expect(iiifServiceBase('images/f1.png')).toBeNull()
  })
})

describe('buildRegionUrl', () => {
  it('builds a region request from a service base and pixel box', () => {
    expect(buildRegionUrl(IIIF_BASE, 60, 76, 400, 34)).toBe(
      `${IIIF_BASE}/60,76,400,34/full/0/default.jpg`,
    )
  })

  it('rounds fractional coordinates', () => {
    expect(buildRegionUrl(IIIF_BASE, 60.4, 75.6, 400.2, 33.9)).toBe(
      `${IIIF_BASE}/60,76,400,34/full/0/default.jpg`,
    )
  })

  it('tolerates a trailing slash on the base and honours overrides', () => {
    expect(buildRegionUrl(`${IIIF_BASE}/`, 0, 0, 10, 10, 'max', 'gray', 'png')).toBe(
      `${IIIF_BASE}/0,0,10,10/max/0/gray.png`,
    )
  })
})

// --- revokeImageSources -----------------------------------------------------

describe('revokeImageSources', () => {
  it('revokes each unique blob URL exactly once', () => {
    const map = new Map([
      ['images/f1.png', 'blob:mock/1'],
      ['f1.png', 'blob:mock/1'], // duplicate value (basename alias)
      ['images/f2.png', 'blob:mock/2'],
    ])
    revokeImageSources(map)
    expect(global.URL.revokeObjectURL).toHaveBeenCalledTimes(2)
    expect(global.URL.revokeObjectURL).toHaveBeenCalledWith('blob:mock/1')
    expect(global.URL.revokeObjectURL).toHaveBeenCalledWith('blob:mock/2')
  })

  it('ignores non-blob URLs', () => {
    revokeImageSources(new Map([['x', 'https://example.org/a.png']]))
    expect(global.URL.revokeObjectURL).not.toHaveBeenCalled()
  })
})

// --- isFolderPickerSupported ------------------------------------------------

describe('isFolderPickerSupported', () => {
  it('reflects presence of window.showDirectoryPicker', () => {
    const w = window as unknown as { showDirectoryPicker?: unknown }
    delete w.showDirectoryPicker
    expect(isFolderPickerSupported()).toBe(false)
    w.showDirectoryPicker = () => {}
    expect(isFolderPickerSupported()).toBe(true)
    delete w.showDirectoryPicker
  })
})

// --- openZipBundle ----------------------------------------------------------

async function makeZipFile(
  files: Record<string, string>,
): Promise<File> {
  const zip = new JSZip()
  for (const [path, content] of Object.entries(files)) {
    zip.file(path, content)
  }
  const blob = await zip.generateAsync({ type: 'blob' })
  return new File([blob], 'bundle.zip', { type: 'application/zip' })
}

describe('openZipBundle', () => {
  it('reads tei.xml and images from a flat bundle', async () => {
    const file = await makeZipFile({
      'tei.xml': TEI_XML,
      'images/f1.png': 'PNG-1',
      'images/f2.png': 'PNG-2',
    })
    const bundle = await openZipBundle(file)

    expect(bundle.content).toBe(TEI_XML)
    expect(bundle.fileName).toBe('tei.xml')
    expect(bundle.teiPath).toBe('tei.xml')
    expect(bundle.dirHandle).toBeUndefined()
    // keyed by relative path and by basename
    expect(bundle.imageSources.get('images/f1.png')).toMatch(/^blob:/)
    expect(bundle.imageSources.get('f1.png')).toBe(
      bundle.imageSources.get('images/f1.png'),
    )
    expect(bundle.imageSources.get('images/f2.png')).toMatch(/^blob:/)
  })

  it('handles a bundle nested inside a top-level folder', async () => {
    const file = await makeZipFile({
      'mybundle/tei.xml': TEI_XML,
      'mybundle/images/f1.png': 'PNG-1',
    })
    const bundle = await openZipBundle(file)

    expect(bundle.teiPath).toBe('mybundle/tei.xml')
    // graphic url "images/f1.png" (relative to tei.xml) must resolve
    expect(bundle.imageSources.get('images/f1.png')).toMatch(/^blob:/)
    expect(bundle.imageSources.get('mybundle/images/f1.png')).toMatch(/^blob:/)
  })

  it('ignores __MACOSX and dotfile cruft', async () => {
    const file = await makeZipFile({
      '__MACOSX/._tei.xml': 'junk',
      '.DS_Store': 'junk',
      'tei.xml': TEI_XML,
      '__MACOSX/images/._f1.png': 'junk',
      'images/f1.png': 'PNG-1',
    })
    const bundle = await openZipBundle(file)

    expect(bundle.teiPath).toBe('tei.xml')
    expect(bundle.imageSources.has('f1.png')).toBe(true)
    expect(bundle.imageSources.has('._f1.png')).toBe(false)
  })

  it('prefers a file literally named tei.xml over other .xml files', async () => {
    const file = await makeZipFile({
      'other.xml': '<other/>',
      'tei.xml': TEI_XML,
    })
    const bundle = await openZipBundle(file)
    expect(bundle.fileName).toBe('tei.xml')
    expect(bundle.content).toBe(TEI_XML)
  })

  it('throws NO_TEI_XML when the archive has no xml', async () => {
    const file = await makeZipFile({ 'images/f1.png': 'PNG-1' })
    await expect(openZipBundle(file)).rejects.toThrow('NO_TEI_XML')
  })
})

// --- File System Access API fakes -------------------------------------------

interface FakeFile {
  kind: 'file'
  name: string
  getFile: () => Promise<File>
  createWritable: () => Promise<{
    write: (d: string) => Promise<void>
    close: () => Promise<void>
  }>
}
interface FakeDir {
  kind: 'directory'
  name: string
  values: () => AsyncIterableIterator<FakeFile | FakeDir>
  getDirectoryHandle: (name: string) => Promise<FakeDir>
  getFileHandle: (name: string) => Promise<FakeFile>
}

function fakeFile(name: string, content: string, writes?: string[]): FakeFile {
  return {
    kind: 'file',
    name,
    // jsdom's File lacks .text(); return a minimal stand-in with the slice
    // of the File API that openFolderBundle actually uses.
    getFile: async () =>
      ({ name, text: async () => content }) as unknown as File,
    createWritable: async () => ({
      write: async (d: string) => {
        writes?.push(d)
      },
      close: async () => {},
    }),
  }
}

function fakeDir(name: string, children: Array<FakeFile | FakeDir>): FakeDir {
  return {
    kind: 'directory',
    name,
    values: async function* () {
      for (const c of children) yield c
    },
    getDirectoryHandle: async (n: string) => {
      const d = children.find((c) => c.kind === 'directory' && c.name === n)
      if (!d) throw new Error(`NotFoundError: ${n}`)
      return d as FakeDir
    },
    getFileHandle: async (n: string) => {
      const f = children.find((c) => c.kind === 'file' && c.name === n)
      if (!f) throw new Error(`NotFoundError: ${n}`)
      return f as FakeFile
    },
  }
}

describe('openFolderBundle', () => {
  afterEach(() => {
    delete (window as unknown as { showDirectoryPicker?: unknown })
      .showDirectoryPicker
  })

  it('reads tei.xml and images from a picked folder', async () => {
    const root = fakeDir('bundle', [
      fakeFile('tei.xml', TEI_XML),
      fakeDir('images', [
        fakeFile('f1.png', 'PNG-1'),
        fakeFile('f2.jpg', 'JPG-2'),
      ]),
    ])
    ;(
      window as unknown as { showDirectoryPicker: () => Promise<FakeDir> }
    ).showDirectoryPicker = async () => root

    const bundle = await openFolderBundle()

    expect(bundle.content).toBe(TEI_XML)
    expect(bundle.fileName).toBe('tei.xml')
    expect(bundle.teiPath).toBe('tei.xml')
    expect(bundle.dirHandle).toBe(root as unknown as FSDirHandle)
    expect(bundle.imageSources.get('images/f1.png')).toMatch(/^blob:/)
    expect(bundle.imageSources.get('images/f2.jpg')).toMatch(/^blob:/)
  })

  it('throws NO_TEI_XML when the folder has no xml', async () => {
    const root = fakeDir('bundle', [fakeFile('f1.png', 'PNG')])
    ;(
      window as unknown as { showDirectoryPicker: () => Promise<FakeDir> }
    ).showDirectoryPicker = async () => root
    await expect(openFolderBundle()).rejects.toThrow('NO_TEI_XML')
  })
})

describe('writeBundleTEI', () => {
  it('writes content into a nested tei file handle', async () => {
    const writes: string[] = []
    const root = fakeDir('bundle', [
      fakeDir('sub', [fakeFile('tei.xml', TEI_XML, writes)]),
    ])
    await writeBundleTEI(
      root as unknown as FSDirHandle,
      'sub/tei.xml',
      '<TEI>edited</TEI>',
    )
    expect(writes).toEqual(['<TEI>edited</TEI>'])
  })

  it('writes content into a top-level tei file handle', async () => {
    const writes: string[] = []
    const root = fakeDir('bundle', [fakeFile('tei.xml', TEI_XML, writes)])
    await writeBundleTEI(
      root as unknown as FSDirHandle,
      'tei.xml',
      '<TEI>v2</TEI>',
    )
    expect(writes).toEqual(['<TEI>v2</TEI>'])
  })
})
