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

// Timestamp suffix so downloads never silently clobber each other.
function timestamped(fileName: string): string {
  const now = new Date()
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

/** A document backed by a GitHub file. `save()` commits to the repository. */
export class GitHubDocumentStore implements DocumentStore {
  readonly kind = 'github' as const
  readonly savesInPlace = true
  readonly imageSources = new Map<string, string>()

  constructor(
    readonly ref: GitHubFileRef,
    private readonly commitMessage: string,
  ) {}

  get fileName(): string {
    return this.ref.path.split('/').pop() || 'document.xml'
  }

  async save(xml: string): Promise<void> {
    const { owner, repo, path, branch } = this.ref

    // A commit needs the blob's current SHA on the target branch.
    const refQuery = branch ? `&ref=${encodeURIComponent(branch)}` : ''
    const getRes = await fetchGitHubAPI(
      `/api/github/files?owner=${owner}&repo=${repo}&path=${path}${refQuery}`,
    )
    if (getRes.status === 401) throw new Error('UNAUTHORIZED')
    if (!getRes.ok) throw new Error('Failed to read the current GitHub file')
    const fileData = await getRes.json()
    const sha = fileData.content?.sha

    const putRes = await fetchGitHubAPI('/api/github/files', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        owner,
        repo,
        path,
        content: xml,
        message: this.commitMessage,
        sha,
        ...(branch ? { branch } : {}),
        // Consecutive saves in one sitting become a single commit.
        squashConsecutive: true,
      }),
    })
    if (putRes.status === 401) throw new Error('UNAUTHORIZED')
    if (!putRes.ok) throw new Error('Failed to commit to GitHub')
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
