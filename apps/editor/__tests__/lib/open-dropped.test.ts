import JSZip from 'jszip'
import { openDropped } from '@/lib/open-dropped'

const TEI = '<TEI xmlns="http://www.tei-c.org/ns/1.0"><text/></TEI>'
const fileItem = (name: string, body: string | Blob) => ({
  kind: 'file',
  getAsFile: () => Object.assign(new Blob([body]), { name, text: async () => body, arrayBuffer: async () => body }),
  webkitGetAsEntry: () => ({ isDirectory: false }),
})
const folderItem = (handle?: unknown) => ({
  kind: 'file',
  getAsFile: () => null,
  webkitGetAsEntry: () => ({ isDirectory: true }),
  ...(handle ? { getAsFileSystemHandle: async () => handle } : {}),
})
const open = (...items: unknown[]) => openDropped({ items } as unknown as DataTransfer)
const folder = (name: string, body: string) => {
  const file = { kind: 'file', name, getFile: async () => ({ text: async () => body }) }
  return { kind: 'directory', name: 'f', async *values() { yield file }, getFileHandle: async () => file }
}

describe('openDropped', () => {
  it('opens a TEI file', async () => {
    expect(await open(fileItem('a.XML', TEI))).toEqual({ kind: 'xml', content: TEI, fileName: 'a.XML' })
  })
  it('opens a folder, and keeps its handle to save back', async () => {
    const dir = folder('tei.xml', TEI)
    expect(await open(folderItem(dir))).toMatchObject({ kind: 'bundle', bundle: { content: TEI, dirHandle: dir } })
  })
  it('says what is wrong otherwise', async () => {
    await expect(open(fileItem('a.xml', '<TEI>'))).rejects.toMatchObject({ code: 'invalidXML' })
    await expect(open(fileItem('a.xml', '<html/>'))).rejects.toMatchObject({ code: 'notTEIDocument' })
    await expect(open(fileItem('a.jpg', ''))).rejects.toMatchObject({ code: 'dropUnsupported' })
    await expect(open(fileItem('a.xml', TEI), fileItem('b.xml', TEI))).rejects.toMatchObject({ code: 'dropOneFile' })
    await expect(open(folderItem())).rejects.toMatchObject({ code: 'folderNotSupported' })
    await expect(open(folderItem(folder('a.txt', '')))).rejects.toMatchObject({ code: 'noTEIInBundle' })
  })
  it('opens a .zip', async () => {
    const zip = new JSZip()
    zip.file('book/tei.xml', TEI)
    const data = await zip.generateAsync({ type: 'uint8array' })
    vi.spyOn(JSZip, 'loadAsync').mockImplementationOnce(() => new JSZip().loadAsync(data))
    expect(await open(fileItem('a.zip', ''))).toMatchObject({ kind: 'bundle', bundle: { content: TEI, fileName: 'tei.xml' } })
  })
})
