// Document storage abstraction.
//
// The editing surface is the same regardless of where a TEI document came
// from; only loading, saving and image resolution differ. A `DocumentStore`
// captures that storage backend. The editor talks to a store and never cares
// whether it is a local folder, a .zip, a GitHub file, or a pasted document.

import { saveAs } from 'file-saver'
import {
  revokeImageSources,
  writeBundleTEI,
  type Bundle,
  type FSDirHandle,
} from './bundle'
import { base64ToUtf8 } from './base64'
import { fetchGitHubAPI } from './github-fetch'

export type DocumentStoreKind = 'local-folder' | 'zip' | 'memory' | 'github'

export interface DocumentStore {
  readonly kind: DocumentStoreKind
  /** Map of `<graphic url>` → object URL for bundle images (empty if none). */
  readonly imageSources: Map<string, string>
  /** Suggested document name, for display and downloads. */
  readonly fileName: string
  /** True when `save()` overwrites an existing local file in place. */
  readonly savesInPlace: boolean
  /** Persist the edited TEI/XML. */
  save(xml: string): Promise<void>
  /** Release any object URLs held by this store. */
  dispose(): void
}

/** The name without the date and time that a download ends with, nor the number a browser adds after them. */
export const withoutTimestamp = (fileName: string): string => fileName.replace(/(?:_\d{8}_\d{6}(?: ?\(\d+\))?)+(?=\.[^.]*$|$)/, '')

// Timestamp suffix so downloads never silently clobber each other.
export function timestamped(name: string, now: Date = new Date()): string {
  const fileName = withoutTimestamp(name) // a file that was downloaded before gets the new time instead of a second one
  const p = (n: number) => String(n).padStart(2, '0')
  const stamp = `${now.getFullYear()}${p(now.getMonth() + 1)}${p(now.getDate())}_${p(now.getHours())}${p(now.getMinutes())}${p(now.getSeconds())}`
  const dot = fileName.lastIndexOf('.')
  return dot > 0
    ? `${fileName.slice(0, dot)}_${stamp}${fileName.slice(dot)}`
    : `${fileName}_${stamp}.xml`
}

/** Trigger a browser download of TEI XML. Exported so the editor can always
 *  offer a local download, even when the active store saves elsewhere (GitHub
 *  commit / local folder). */
export function downloadXML(xml: string, fileName: string): void {
  saveAs(new Blob([xml], { type: 'text/xml;charset=utf-8' }), timestamped(fileName))
}

/** A document loaded from a local folder. `save()` overwrites `tei.xml`. */
export class LocalFolderStore implements DocumentStore {
  readonly kind = 'local-folder' as const
  readonly savesInPlace = true

  constructor(
    private readonly dirHandle: FSDirHandle,
    private readonly teiPath: string,
    readonly imageSources: Map<string, string>,
    readonly fileName: string,
  ) {}

  async save(xml: string): Promise<void> {
    await writeBundleTEI(this.dirHandle, this.teiPath, xml)
  }

  dispose(): void {
    revokeImageSources(this.imageSources)
  }
}

/** A document loaded from a .zip archive. `save()` downloads a new file. */
export class ZipStore implements DocumentStore {
  readonly kind = 'zip' as const
  readonly savesInPlace = false

  constructor(
    readonly imageSources: Map<string, string>,
    readonly fileName: string,
  ) {}

  async save(xml: string): Promise<void> {
    downloadXML(xml, this.fileName)
  }

  dispose(): void {
    revokeImageSources(this.imageSources)
  }
}

/** A document with no backing file (pasted XML, a sample, a plain upload). */
export class MemoryStore implements DocumentStore {
  readonly kind = 'memory' as const
  readonly savesInPlace = false
  readonly imageSources = new Map<string, string>()

  constructor(readonly fileName: string = 'document.xml') {}

  async save(xml: string): Promise<void> {
    downloadXML(xml, this.fileName)
  }

  dispose(): void {
    // No object URLs are held.
  }
}

export interface GitHubFileRef {
  owner: string
  repo: string
  path: string
  /** Optional branch name; when omitted, GitHub's default branch is used. */
  branch?: string
}

/** The file on GitHub holds another text than the one these edits started from; nothing was written. */
export class FileChangedError extends Error {
  constructor(path: string) {
    super(`${path} was changed on GitHub after it was opened`)
    this.name = 'FileChangedError'
  }
}

/** The wait before a file is read again that GitHub has answered with too old a text for. */
const REREAD_MS = 1500

const HEADER_END = '</teiHeader>'

/** The file from the end of its header on, whatever the spaces around the tags; null without a header. */
function bodyOf(xml: string): string | null {
  const at = xml.indexOf(HEADER_END)
  return at < 0 ? null : xml.slice(at + HEADER_END.length).replace(/[ \t\r\n]*([<>])[ \t\r\n]*/g, '$1')
}

/** `xml` with everything up to the end of the header as it is in `current`. */
function withHeaderOf(xml: string, current: string): string {
  return current.slice(0, current.indexOf(HEADER_END)) + xml.slice(xml.indexOf(HEADER_END))
}

/**
 * A document backed by a GitHub file. `save()` commits to the repository.
 *
 * `opened` is the text the edits start from. Someone else may have changed the file since: if only its header
 * is another one (the status, the assignee or the list of line types, all written without this editor knowing),
 * that header is kept and the text saved with it. If the text or the regions are others, nothing is written.
 */
export class GitHubDocumentStore implements DocumentStore {
  readonly kind = 'github' as const
  readonly savesInPlace = true
  readonly imageSources = new Map<string, string>()

  constructor(
    readonly ref: GitHubFileRef,
    private readonly commitMessage: string,
    private opened?: string,
  ) {}

  /** Another XML was put in place of the file's: its own header is to be saved. */
  ownHeader = false

  /** What the file held before the last save here. */
  private before?: string

  /** The text the edits start from: as opened, then as last saved. */
  get base(): string | undefined {
    return this.opened
  }

  get fileName(): string {
    return this.ref.path.split('/').pop() || 'document.xml'
  }

  /** The file as GitHub has it now, with the blob SHA that a commit needs. */
  private async read(): Promise<{ text: string; sha?: string }> {
    const { owner, repo, path, branch } = this.ref
    const q = new URLSearchParams({ owner, repo, path })
    if (branch) q.set('ref', branch)
    const getRes = await fetchGitHubAPI(`/api/github/files?${q.toString()}`)
    if (getRes.status === 401) throw new Error('UNAUTHORIZED')
    if (!getRes.ok) throw new Error('Failed to read the current GitHub file')
    const { content } = await getRes.json()
    return { text: this.opened === undefined ? '' : base64ToUtf8(content?.content ?? ''), sha: content?.sha }
  }

  async save(xml: string): Promise<void> {
    const { owner, repo, path, branch } = this.ref
    let file = await this.read()
    // Right after a save GitHub may still answer with the file as it was before it. That is no one else's work.
    for (let i = 0; i < 2 && this.before !== undefined && file.text === this.before && file.text !== this.opened; i++) {
      await new Promise((done) => setTimeout(done, REREAD_MS))
      file = await this.read()
    }
    const { text: current, sha } = file
    let content = xml
    if (this.opened !== undefined) {
      if (current !== this.opened && (bodyOf(current) === null || bodyOf(current) !== bodyOf(this.opened))) throw new FileChangedError(path)
      if (!this.ownHeader && bodyOf(xml) !== null && bodyOf(current) !== null) content = withHeaderOf(xml, current)
    }

    const putRes = await fetchGitHubAPI('/api/github/files', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        owner,
        repo,
        path,
        content,
        message: this.commitMessage,
        sha,
        ...(branch ? { branch } : {}),
        // Consecutive saves in one sitting become a single commit.
        squashConsecutive: true,
      }),
    })
    if (putRes.status === 401) throw new Error('UNAUTHORIZED')
    if (!putRes.ok) throw new Error('Failed to commit to GitHub')
    if (this.opened !== undefined) {
      this.before = current
      this.opened = content
    }
    this.ownHeader = false
  }

  dispose(): void {
    // No object URLs are held.
  }
}

/** Build the appropriate store for a loaded bundle. */
export function createStoreFromBundle(bundle: Bundle): DocumentStore {
  if (bundle.dirHandle && bundle.teiPath) {
    return new LocalFolderStore(
      bundle.dirHandle,
      bundle.teiPath,
      bundle.imageSources,
      bundle.fileName,
    )
  }
  return new ZipStore(bundle.imageSources, bundle.fileName)
}
