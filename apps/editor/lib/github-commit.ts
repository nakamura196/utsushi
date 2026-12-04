// One commit with several files, on top of the current head of the default branch.
//
// Adding a page writes the page TEI, possibly its image, and the book's
// book.json together. Doing that as separate "PUT contents" calls could leave a
// page that the book does not list (or the reverse) when a later call fails.
// Here the files go into one tree and one commit, and the branch is moved with
// a fast-forward-only update: if someone else committed in between, GitHub
// refuses, and the whole thing is prepared again from the new head.
//
// `prepare` is called with a reader bound to the head commit, so the files it
// returns are based on exactly what that commit holds (no lost updates to book.json).

import type { Octokit } from '@octokit/rest'
import { base64ToUtf8 } from '@/lib/base64'

export interface CommitFile {
  path: string
  /** Text (UTF-8), or base64 for binary files such as images. */
  content: string
  encoding?: 'utf-8' | 'base64'
}

export interface HeadReader {
  headSha: string
  /** The file's text at the head commit, or null when it does not exist. Text files only. */
  readText(path: string): Promise<string | null>
  /** Whether anything (file or folder) exists at the path at the head commit. */
  exists(path: string): Promise<boolean>
}

export class CommitConflictError extends Error {
  constructor(message = 'The repository changed while saving. Please try again.') {
    super(message)
    this.name = 'CommitConflictError'
  }
}

type GitHubError = Error & { status?: number }

export async function commitFiles(
  octokit: Octokit,
  {
    owner,
    repo,
    message,
    prepare,
    branch,
    attempts = 3,
  }: {
    owner: string
    repo: string
    message: string
    prepare: (reader: HeadReader) => Promise<CommitFile[]>
    /** Target branch name. Defaults to the repository's default branch. */
    branch?: string
    attempts?: number
  },
): Promise<{ commitSha: string }> {
  const targetBranch = branch || (await octokit.repos.get({ owner, repo })).data.default_branch
  const ref = `heads/${targetBranch}`

  for (let attempt = 1; ; attempt++) {
    const { data: refData } = await octokit.git.getRef({ owner, repo, ref })
    const headSha = refData.object.sha
    const { data: headCommit } = await octokit.git.getCommit({ owner, repo, commit_sha: headSha })

    const getAtHead = async (path: string) => {
      try {
        const { data } = await octokit.repos.getContent({ owner, repo, path, ref: headSha })
        return data
      } catch (error) {
        if ((error as GitHubError).status === 404) return null
        throw error
      }
    }
    const reader: HeadReader = {
      headSha,
      async readText(path) {
        const data = await getAtHead(path)
        if (!data || Array.isArray(data) || data.type !== 'file') return null
        if (!('content' in data) || typeof data.content !== 'string') return null
        // Past 1 MB the contents API sends no content (encoding "none"): read the blob instead,
        // never treat a large file as empty.
        if (data.content === '' && 'encoding' in data && data.encoding === 'none') {
          const { data: blob } = await octokit.git.getBlob({ owner, repo, file_sha: data.sha })
          return base64ToUtf8(blob.content)
        }
        return base64ToUtf8(data.content)
      },
      async exists(path) {
        return (await getAtHead(path)) !== null
      },
    }

    const files = await prepare(reader)
    if (files.length === 0) return { commitSha: headSha }

    const tree = await Promise.all(
      files.map(async (f) => {
        if (f.encoding === 'base64') {
          const { data: blob } = await octokit.git.createBlob({ owner, repo, content: f.content, encoding: 'base64' })
          return { path: f.path, mode: '100644' as const, type: 'blob' as const, sha: blob.sha }
        }
        return { path: f.path, mode: '100644' as const, type: 'blob' as const, content: f.content }
      }),
    )
    const { data: newTree } = await octokit.git.createTree({ owner, repo, base_tree: headCommit.tree.sha, tree })
    const { data: commit } = await octokit.git.createCommit({
      owner,
      repo,
      message,
      tree: newTree.sha,
      parents: [headSha],
    })
    try {
      // Not forced: GitHub refuses (422) unless this is a fast-forward.
      await octokit.git.updateRef({ owner, repo, ref, sha: commit.sha, force: false })
      return { commitSha: commit.sha }
    } catch (error) {
      if ((error as GitHubError).status !== 422) throw error
      if (attempt >= attempts) throw new CommitConflictError()
    }
  }
}
