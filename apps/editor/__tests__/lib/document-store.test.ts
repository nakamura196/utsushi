import type { Mock } from 'vitest'
import { saveAs } from 'file-saver'
import {
  LocalFolderStore,
  ZipStore,
  MemoryStore,
  FileChangedError,
  GitHubDocumentStore,
  createStoreFromBundle,
  timestamped,
  withoutTimestamp,
} from '@/lib/document-store'
import { fetchGitHubAPI } from '@/lib/github-fetch'
import type { Bundle, FSDirHandle } from '@/lib/bundle'

vi.mock('file-saver', () => ({ saveAs: vi.fn() }))
vi.mock('@/lib/github-fetch', () => ({ fetchGitHubAPI: vi.fn() }))

const mockedSaveAs = saveAs as unknown as Mock
const mockedFetch = fetchGitHubAPI as unknown as Mock

beforeAll(() => {
  global.URL.revokeObjectURL = vi.fn()
})

beforeEach(() => {
  mockedSaveAs.mockClear()
  mockedFetch.mockReset()
  ;(global.URL.revokeObjectURL as Mock).mockClear()
})

function fakeResponse(status: number, body?: unknown): Response {
  return {
    status,
    ok: status >= 200 && status < 300,
    json: async () => body,
  } as unknown as Response
}

// --- File System Access API fake -------------------------------------------

function fakeFile(name: string, writes: string[]) {
  return {
    kind: 'file' as const,
    name,
    getFile: async () => ({ name, text: async () => '' }) as unknown as File,
    createWritable: async () => ({
      write: async (d: string) => {
        writes.push(d)
      },
      close: async () => {},
    }),
  }
}

function fakeDir(name: string, children: ReturnType<typeof fakeFile>[]) {
  return {
    kind: 'directory' as const,
    name,
    values: async function* () {
      for (const c of children) yield c
    },
    getDirectoryHandle: async () => {
      throw new Error('not used')
    },
    getFileHandle: async (n: string) => {
      const f = children.find((c) => c.name === n)
      if (!f) throw new Error(`NotFoundError: ${n}`)
      return f
    },
  }
}

// --- MemoryStore ------------------------------------------------------------

describe('MemoryStore', () => {
  it('is a non-in-place store with no images', () => {
    const store = new MemoryStore()
    expect(store.kind).toBe('memory')
    expect(store.savesInPlace).toBe(false)
    expect(store.imageSources.size).toBe(0)
    expect(store.fileName).toBe('document.xml')
  })

  it('downloads on save with a timestamped filename', async () => {
    const store = new MemoryStore('edited.xml')
    await store.save('<TEI/>')
    expect(mockedSaveAs).toHaveBeenCalledTimes(1)
    const [blob, name] = mockedSaveAs.mock.calls[0]
    expect(blob).toBeInstanceOf(Blob)
    expect(name).toMatch(/^edited_\d{8}_\d{6}\.xml$/)
  })

  it('dispose does not throw', () => {
    expect(() => new MemoryStore().dispose()).not.toThrow()
  })
})

// --- names with a date and time ---

describe('withoutTimestamp', () => {
  it('gives the name of the book back, whatever the downloads have added', () => {
    for (const name of ['020-01_20270102_110305.xml', '020-01_20270102_110305 (1).xml', '020-01_20270102_110305(2).xml', '020-01_20270101_090000_20270102_110305.xml', '020-01.xml']) expect(withoutTimestamp(name)).toBe('020-01.xml')
  })
  it('leaves what belongs to the name', () => {
    for (const name of ['054-05_1_.xml', '248-07(1).xml', 'a_20270102.xml', 'a_20270102_110305_b.xml', '20270102_110305.xml']) expect(withoutTimestamp(name)).toBe(name)
    expect(withoutTimestamp('248-07(1)_20270102_110305.xml')).toBe('248-07(1).xml')
  })
  it('has one time in the name of a file that is downloaded, opened and downloaded again', () => {
    const at = new Date(2027, 0, 2, 11, 3, 5)
    expect(timestamped('020-01_20270101_090000.xml', at)).toBe('020-01_20270102_110305.xml')
  })
})

// --- ZipStore ---------------------------------------------------------------

describe('ZipStore', () => {
  it('exposes the bundle images and does not save in place', () => {
    const images = new Map([['images/f1.png', 'blob:mock/1']])
    const store = new ZipStore(images, 'tei.xml')
    expect(store.kind).toBe('zip')
    expect(store.savesInPlace).toBe(false)
    expect(store.imageSources).toBe(images)
  })

  it('downloads on save', async () => {
    const store = new ZipStore(new Map(), 'tei.xml')
    await store.save('<TEI/>')
    expect(mockedSaveAs).toHaveBeenCalledTimes(1)
    expect(mockedSaveAs.mock.calls[0][1]).toMatch(/^tei_\d{8}_\d{6}\.xml$/)
  })

  it('revokes its object URLs on dispose', () => {
    const store = new ZipStore(
      new Map([
        ['images/f1.png', 'blob:mock/1'],
        ['f1.png', 'blob:mock/1'],
        ['images/f2.png', 'blob:mock/2'],
      ]),
      'tei.xml',
    )
    store.dispose()
    expect(global.URL.revokeObjectURL).toHaveBeenCalledTimes(2)
  })
})

// --- LocalFolderStore -------------------------------------------------------

describe('LocalFolderStore', () => {
  it('saves in place by writing back to the tei file', async () => {
    const writes: string[] = []
    const dir = fakeDir('bundle', [fakeFile('tei.xml', writes)])
    const store = new LocalFolderStore(
      dir as unknown as FSDirHandle,
      'tei.xml',
      new Map(),
      'tei.xml',
    )
    expect(store.kind).toBe('local-folder')
    expect(store.savesInPlace).toBe(true)

    await store.save('<TEI>edited</TEI>')
    expect(writes).toEqual(['<TEI>edited</TEI>'])
    // In-place save never triggers a download.
    expect(mockedSaveAs).not.toHaveBeenCalled()
  })

  it('revokes its object URLs on dispose', () => {
    const dir = fakeDir('bundle', [fakeFile('tei.xml', [])])
    const store = new LocalFolderStore(
      dir as unknown as FSDirHandle,
      'tei.xml',
      new Map([['images/f1.png', 'blob:mock/1']]),
      'tei.xml',
    )
    store.dispose()
    expect(global.URL.revokeObjectURL).toHaveBeenCalledWith('blob:mock/1')
  })
})

// --- GitHubDocumentStore ----------------------------------------------------

describe('GitHubDocumentStore', () => {
  const ref = { owner: 'me', repo: 'docs', path: 'tei/sample.xml' }

  it('is an in-place github store with no images', () => {
    const store = new GitHubDocumentStore(ref, 'commit message')
    expect(store.kind).toBe('github')
    expect(store.savesInPlace).toBe(true)
    expect(store.imageSources.size).toBe(0)
    expect(store.fileName).toBe('sample.xml')
  })

  it('commits by fetching the SHA then PUTting the content', async () => {
    mockedFetch
      .mockResolvedValueOnce(fakeResponse(200, { content: { sha: 'SHA123' } }))
      .mockResolvedValueOnce(fakeResponse(200))
    const store = new GitHubDocumentStore(ref, 'Update tei/sample.xml')

    await store.save('<TEI>edited</TEI>')

    expect(mockedFetch).toHaveBeenCalledTimes(2)
    const shaQuery = new URL(mockedFetch.mock.calls[0][0], 'http://x').searchParams
    expect(Object.fromEntries(shaQuery)).toEqual({
      owner: 'me',
      repo: 'docs',
      path: 'tei/sample.xml',
    })
    const [url, init] = mockedFetch.mock.calls[1]
    expect(url).toBe('/api/github/files')
    expect(init.method).toBe('PUT')
    expect(JSON.parse(init.body)).toMatchObject({
      owner: 'me',
      repo: 'docs',
      path: 'tei/sample.xml',
      content: '<TEI>edited</TEI>',
      message: 'Update tei/sample.xml',
      sha: 'SHA123',
      squashConsecutive: true,
    })
  })

  describe('when the file may have been changed since it was opened', () => {
    const file = (status: string, text: string, indent = '  ') => `<?xml version="1.0"?>\n<TEI><teiHeader>${status}</teiHeader>\n${indent}<text><p>${text}</p></text>\n</TEI>`
    const opened = file('todo', '甲')
    const save = async (current: string, mine: string, setUp?: (s: GitHubDocumentStore) => void) => {
      mockedFetch
        .mockResolvedValueOnce(fakeResponse(200, { content: { sha: 'NOW', content: Buffer.from(current, 'utf8').toString('base64') } }))
        .mockResolvedValueOnce(fakeResponse(200))
      const store = new GitHubDocumentStore(ref, 'm', opened)
      setUp?.(store)
      await store.save(mine)
      return { store, written: JSON.parse(mockedFetch.mock.calls[1][1].body).content as string }
    }

    it('writes nothing over another text', async () => {
      await expect(save(file('todo', '乙'), file('todo', '丙'))).rejects.toThrow(FileChangedError)
      expect(mockedFetch).toHaveBeenCalledTimes(1)
    })
    it('keeps the header someone else wrote, and saves the text with it', async () => {
      const { store, written } = await save(file('done', '甲'), file('todo', '丙'))
      expect(written).toBe(file('done', '丙'))
      expect(store.base).toBe(written) // the next save starts from it
    })
    it('takes other spaces between the tags for the same text', async () => {
      const { written } = await save(file('done', '甲', '\t\t'), file('todo', '丙'))
      expect(written).toBe(file('done', '丙'))
    })
    it('reads again when GitHub still answers with the file as it was before the last save', async () => {
      vi.useFakeTimers()
      const answer = (text: string, sha: string) => fakeResponse(200, { content: { sha, content: Buffer.from(text, 'utf8').toString('base64') } })
      const second = file('todo', '乙')
      mockedFetch
        .mockResolvedValueOnce(answer(opened, 'S1'))
        .mockResolvedValueOnce(fakeResponse(200))
        .mockResolvedValueOnce(answer(opened, 'S1'))
        .mockResolvedValueOnce(answer(second, 'S2'))
        .mockResolvedValueOnce(fakeResponse(200))
      const store = new GitHubDocumentStore(ref, 'msg', opened)
      await store.save(second)
      const saving = store.save(file('todo', '丙'))
      await vi.runAllTimersAsync()
      await saving
      vi.useRealTimers()
      expect(JSON.parse(mockedFetch.mock.calls[4][1].body)).toMatchObject({ sha: 'S2', content: file('todo', '丙') })
    })
    it('saves the header of an XML put in place of the file', async () => {
      const { store, written } = await save(opened, file('new', '丙'), (s) => (s.ownHeader = true))
      expect(written).toBe(file('new', '丙'))
      expect(store.ownHeader).toBe(false)
    })
  })

  it('throws UNAUTHORIZED on a 401 response', async () => {
    mockedFetch.mockResolvedValueOnce(fakeResponse(401))
    const store = new GitHubDocumentStore(ref, 'msg')
    await expect(store.save('<TEI/>')).rejects.toThrow('UNAUTHORIZED')
  })

  it('throws when the commit (PUT) fails', async () => {
    mockedFetch
      .mockResolvedValueOnce(fakeResponse(200, { content: { sha: 'S' } }))
      .mockResolvedValueOnce(fakeResponse(500))
    const store = new GitHubDocumentStore(ref, 'msg')
    await expect(store.save('<TEI/>')).rejects.toThrow(/commit/i)
  })

  it('reads SHA from and commits to the specified branch', async () => {
    mockedFetch
      .mockResolvedValueOnce(fakeResponse(200, { content: { sha: 'BRANCH_SHA' } }))
      .mockResolvedValueOnce(fakeResponse(200))
    const store = new GitHubDocumentStore(
      { ...ref, branch: 'feat/ocr-trial' },
      'Update tei/sample.xml',
    )

    await store.save('<TEI>branch</TEI>')

    expect(mockedFetch).toHaveBeenCalledTimes(2)
    const getUrl = new URL(String(mockedFetch.mock.calls[0][0]), 'http://x')
    expect(getUrl.searchParams.get('ref')).toBe('feat/ocr-trial')
    const [, init] = mockedFetch.mock.calls[1]
    expect(JSON.parse(init.body)).toMatchObject({
      owner: 'me',
      repo: 'docs',
      path: 'tei/sample.xml',
      branch: 'feat/ocr-trial',
      sha: 'BRANCH_SHA',
      squashConsecutive: true,
    })
  })
})

// --- createStoreFromBundle --------------------------------------------------

describe('createStoreFromBundle', () => {
  const baseBundle: Bundle = {
    content: '<TEI/>',
    fileName: 'tei.xml',
    imageSources: new Map([['images/f1.png', 'blob:mock/1']]),
  }

  it('builds a LocalFolderStore when a directory handle is present', () => {
    const dir = fakeDir('bundle', [fakeFile('tei.xml', [])])
    const store = createStoreFromBundle({
      ...baseBundle,
      dirHandle: dir as unknown as FSDirHandle,
      teiPath: 'tei.xml',
    })
    expect(store).toBeInstanceOf(LocalFolderStore)
    expect(store.savesInPlace).toBe(true)
  })

  it('builds a ZipStore when there is no directory handle', () => {
    const store = createStoreFromBundle(baseBundle)
    expect(store).toBeInstanceOf(ZipStore)
    expect(store.savesInPlace).toBe(false)
    expect(store.imageSources).toBe(baseBundle.imageSources)
  })
})
