// The latest commit of a book's file (OCR) or folder (genetic), for the "Last commit" column of the book lists.
//
// One REST call per book (`GET /repos/{owner}/{repo}/commits?path=…&per_page=1`), made only for the rows on
// screen (src/pages/Books.tsx). Unlike the status columns this also sees commits made outside the app
// (a local push, a script). Nothing is written anywhere; the answers are kept in memory for the page.

import { useCallback, useEffect, useRef, useState } from 'react'
import type { Octokit } from '@octokit/rest'
import { browserOctokit } from '@/lib/github-routes'

export interface LastCommit {
  /** Committer date: when the commit was made (for a pushed commit, close to the push). */
  at: string
  /** GitHub login when GitHub knows the author, else the name in the commit. */
  by?: string
  sha: string
}

/** null = no commit touches the path on that branch; 'error' = the call failed. */
export type LastCommitState = LastCommit | null | 'error'

/** At most this many calls at once. */
const PARALLEL = 4

export async function fetchLastCommit(octokit: Octokit, owner: string, repo: string, path: string, branch?: string): Promise<LastCommit | null> {
  const { data } = await octokit.repos.listCommits({ owner, repo, path, per_page: 1, ...(branch ? { sha: branch } : {}) })
  const c = data[0]
  if (!c) return null
  return {
    at: c.commit.committer?.date ?? c.commit.author?.date ?? '',
    by: c.author?.login ?? c.commit.author?.name ?? undefined,
    sha: c.sha,
  }
}

/**
 * The last commit per path, asked for on demand. `request(paths)` queues the paths not asked yet;
 * the answers arrive in `commits`. Changing the repository or branch starts over.
 */
export function useLastCommits(owner: string, repo: string, branch: string | undefined, fetchOne: typeof fetchLastCommit = fetchLastCommit) {
  const [commits, setCommits] = useState<Record<string, LastCommitState>>({})
  const asked = useRef(new Set<string>())
  const queue = useRef<string[]>([])
  const running = useRef(0)
  const generation = useRef(0)
  const octokit = useRef<Octokit | null>(null)

  useEffect(() => {
    generation.current++
    asked.current = new Set()
    queue.current = []
    running.current = 0
    octokit.current = null
    setCommits({})
  }, [owner, repo, branch])

  const pump = useCallback(() => {
    const gen = generation.current
    while (running.current < PARALLEL && queue.current.length > 0) {
      const path = queue.current.shift()!
      running.current++
      octokit.current ??= browserOctokit()
      fetchOne(octokit.current, owner, repo, path, branch)
        .then(
          (c) => c as LastCommitState,
          () => 'error' as const,
        )
        .then((state) => {
          if (gen !== generation.current) return
          running.current--
          setCommits((prev) => ({ ...prev, [path]: state }))
          pump()
        })
    }
  }, [owner, repo, branch, fetchOne])

  const request = useCallback(
    (paths: Iterable<string>) => {
      let added = false
      for (const p of paths) {
        if (asked.current.has(p)) continue
        asked.current.add(p)
        queue.current.push(p)
        added = true
      }
      if (added) pump()
    },
    [pump],
  )

  return { commits, request }
}
