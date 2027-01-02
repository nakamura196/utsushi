import JSZip from 'jszip'
import { bulkDownloadZipName, selectBooksForDownload } from '@/lib/bulk-xml'
import { timestamped } from '@/lib/document-store'
import { BookStoreError, mapLimit, readFileBase64 } from '@/lib/book-store'

/** What the browser is to save. */
export interface BooksDownload {
  blob: Blob
  fileName: string
}

/**
 * The files of the chosen books, exactly as they are on GitHub: one book as its own XML file, several in a ZIP.
 * The name of what is saved ends with the date and time; the files inside a ZIP keep the names of the books.
 * If any of them cannot be read there is no download at all, so that a ZIP never misses a book without saying so.
 */
export async function readBooksForDownload(
  owner: string,
  repo: string,
  dir: string,
  paths: readonly string[],
  options: { branch?: string; onProgress?: (done: number, total: number) => void; now?: Date; read?: typeof readFileBase64 } = {},
): Promise<BooksDownload> {
  const { targets, rejected } = selectBooksForDownload(paths, { dir })
  if (rejected.length > 0 || targets.length === 0) {
    const path = rejected[0]?.path ?? dir
    throw new BookStoreError('failed', `Not a book file: ${path}`, { key: 'notFound', values: { path } })
  }
  const read = options.read ?? readFileBase64
  let done = 0
  let failed = false
  options.onProgress?.(0, targets.length)
  const contents = await mapLimit(targets, 4, async ({ path }) => {
    if (failed) return '' // another file already ended the download
    try {
      const content = await read(owner, repo, path, options.branch)
      options.onProgress?.(++done, targets.length)
      return content
    } catch (error) {
      failed = true
      throw error
    }
  })
  if (targets.length === 1) {
    const bytes = Uint8Array.from(atob(contents[0]), (c) => c.charCodeAt(0))
    return { blob: new Blob([bytes], { type: 'application/xml' }), fileName: timestamped(targets[0].archiveName, options.now) }
  }
  const zip = new JSZip()
  targets.forEach((t, i) => zip.file(t.archiveName, contents[i], { base64: true }))
  return {
    blob: await zip.generateAsync({ type: 'blob', compression: 'DEFLATE' }),
    fileName: bulkDownloadZipName(repo, options.now),
  }
}
