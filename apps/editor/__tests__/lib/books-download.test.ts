import JSZip from 'jszip'
import { readFileBase64 } from '@/lib/book-store'
import { readBooksForDownload } from '@/lib/books-download'

const b64 = (s: string) => Buffer.from(s, 'utf8').toString('base64')
const bytes = (blob: Blob) =>
  new Promise<ArrayBuffer>((resolve, reject) => {
    const r = new FileReader()
    r.onload = () => resolve(r.result as ArrayBuffer)
    r.onerror = () => reject(r.error)
    r.readAsArrayBuffer(blob)
  })

describe('readBooksForDownload', () => {
  const text: Record<string, string> = { 'docs/001-10.xml': '\uFEFF<TEI>〓\r\n</TEI>', 'docs/001-02.xml': '<TEI>□</TEI>\n' }
  const read = async (_o: string, _r: string, path: string) => b64(text[path])

  it('keeps every byte, and says how far it is', async () => {
    const progress: string[] = []
    const { blob, fileName } = await readBooksForDownload('o', 'r', 'docs', Object.keys(text), {
      read,
      now: new Date(2026, 11, 31, 9, 5, 7),
      onProgress: (d, n) => progress.push(`${d}/${n}`),
    })
    expect(fileName).toBe('r-xml-20261231_090507.zip')
    const zip = await JSZip.loadAsync(await bytes(blob))
    for (const path of Object.keys(text)) {
      expect(Buffer.from(await zip.file(path.slice(5))!.async('uint8array')).equals(Buffer.from(text[path], 'utf8'))).toBe(true)
    }
    expect(progress).toEqual(['0/2', '1/2', '2/2'])
  })

  it('gives one book as its own file', async () => {
    const { blob, fileName } = await readBooksForDownload('o', 'r', 'docs', ['docs/001-10.xml'], { read, now: new Date(2026, 11, 31, 9, 5, 7) })
    expect(fileName).toBe('001-10_20261231_090507.xml')
    expect(Buffer.from(await bytes(blob)).equals(Buffer.from(text['docs/001-10.xml'], 'utf8'))).toBe(true)
  })

  it('fails as a whole when a file cannot be read or is no book', async () => {
    const failing = async (o: string, r: string, path: string) => {
      if (path.includes('001-02')) throw new Error('gone')
      return read(o, r, path)
    }
    await expect(readBooksForDownload('o', 'r', 'docs', Object.keys(text), { read: failing })).rejects.toThrow('gone')
    await expect(readBooksForDownload('o', 'r', 'docs', ['docs/001-10.xml', 'other/x.xml'], { read })).rejects.toThrow('other/x.xml')
  })
})

describe('readFileBase64', () => {
  const answer = (content: unknown) => async () => ({ ok: true, status: 200, json: async () => ({ type: 'file', content }) }) as Response

  it('reads a file over 1 MB as a blob, and never takes an empty one for a book', async () => {
    const octokit = { git: { getBlob: async () => ({ data: { content: 'QUJD\nREVG\n' } }) } }
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    expect(await readFileBase64('o', 'r', 'a.xml', undefined, answer({ content: '', encoding: 'none', sha: 's' }), octokit as any)).toBe('QUJDREVG')
    await expect(readFileBase64('o', 'r', 'a.xml', undefined, answer({ content: '', encoding: 'base64' }))).rejects.toThrow('a.xml')
  })
})
