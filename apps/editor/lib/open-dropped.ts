// Opening what was dropped on the editor: a TEI/XML file, a .zip bundle or a
// folder bundle. Failures are thrown as `DropError`, whose code is a key of the
// `LoadXML` messages.

import { openZipBundle, readFolderBundle, type Bundle, type FSDirHandle } from './bundle'

export type Dropped =
  | { kind: 'xml'; content: string; fileName: string }
  | { kind: 'bundle'; bundle: Bundle }

type DropErrorCode =
  | 'invalidXML'
  | 'notTEIDocument'
  | 'noTEIInBundle'
  | 'folderNotSupported'
  | 'dropOneFile'
  | 'dropUnsupported'
  | 'errorLoading'

export class DropError extends Error {
  constructor(readonly code: DropErrorCode) {
    super(code)
  }
}

/** What is wrong with a text that should be a TEI document, or null. */
export function teiProblem(content: string): 'invalidXML' | 'notTEIDocument' | null {
  const doc = new DOMParser().parseFromString(content, 'text/xml')
  if (doc.querySelector('parsererror')) return 'invalidXML'
  return doc.querySelector('TEI') ? null : 'notTEIDocument'
}

type DropItem = DataTransferItem & {
  getAsFileSystemHandle?: () => Promise<{ kind: 'file' | 'directory' } | null>
}

/** Read a drop. The browser empties the DataTransfer once the drop event is over,
 *  so everything is taken from it before the first await. */
export async function openDropped(data: DataTransfer): Promise<Dropped> {
  const items = (Array.from(data.items) as DropItem[]).filter((i) => i.kind === 'file')
  if (items.length !== 1) throw new DropError('dropOneFile')
  const [item] = items
  const isFolder = item.webkitGetAsEntry?.()?.isDirectory ?? false
  const file = isFolder ? null : item.getAsFile()
  const handle = isFolder ? item.getAsFileSystemHandle?.() : undefined

  try {
    if (isFolder) {
      const dir = await handle
      if (dir?.kind !== 'directory') throw new DropError('folderNotSupported')
      return { kind: 'bundle', bundle: await readFolderBundle(dir as unknown as FSDirHandle) }
    }
    if (!file) throw new DropError('errorLoading')
    if (/\.zip$/i.test(file.name)) return { kind: 'bundle', bundle: await openZipBundle(file) }
    if (!/\.xml$/i.test(file.name)) throw new DropError('dropUnsupported')
    const content = await file.text()
    const problem = teiProblem(content)
    if (problem) throw new DropError(problem)
    return { kind: 'xml', content, fileName: file.name }
  } catch (e) {
    if (e instanceof DropError) throw e
    if ((e as Error)?.message === 'NO_TEI_XML') throw new DropError('noTEIInBundle')
    console.error('Error opening the dropped file:', e)
    throw new DropError('errorLoading')
  }
}
