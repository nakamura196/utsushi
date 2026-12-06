// The latest commit of a book's file (OCR) or folder (genetic), for the "Last commit" column of the book lists.
//
// One REST call per book (`GET /repos/{owner}/{repo}/commits?path=…&per_page=1`). These calls share the
// GitHub hourly limit with saving (5,000 signed in, 60 signed out), and a list can hold thousands of books,
// so three things keep the column cheap:
// - Only the rows still on screen 0.3 s after scrolling stops are asked; rows that scrolled away leave the queue.
// - When GitHub says fewer than a tenth of the hour's calls are left, asking stops, keeping the rest for saving.
// - Answers are kept in sessionStorage for 10 minutes, so reopening the list does not ask again.
// Nothing is written to the repository.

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

/** What one call learned: the commit, and GitHub's count of calls left this hour (when it said). */
export interface LastCommitAnswer {
  commit: LastCommit | null
  remaining?: number
  limit?: number
}

/** At most this many calls at once. */
const PARALLEL = 4
/** Ask only after scrolling has been still this long. */
export const SETTLE_MS = 300
/** Stop asking when fewer than this share of the hour's calls are left. */
const RESERVE_SHARE = 0.1
/** How long a stored answer is trusted. */
export const CACHE_MS = 10 * 60 * 1000

function rateOf(headers: Record<string, unknown> | undefined): { remaining?: number; limit?: number } {
  const num = (v: unknown) => (v === undefined || v === null || v === '' || !Number.isFinite(Number(v)) ? undefined : Number(v))
  return { remaining: num(headers?.['x-ratelimit-remaining']), limit: num(headers?.['x-ratelimit-limit']) }
}

/** Fails with the error GitHub gave; when that error carries the limit headers, they are on `error.rate`. */
export async function fetchLastCommit(octokit: Octokit, owner: string, repo: string, path: string, branch?: string): Promise<LastCommitAnswer> {
  let res
  try {
    res = await octokit.repos.listCommits({ owner, repo, path, per_page: 1, ...(branch ? { sha: branch } : {}) })
  } catch (error) {
    const headers = (error as { response?: { headers?: Record<string, unknown> } })?.response?.headers
    throw Object.assign(error instanceof Error ? error : new Error(String(error)), { rate: rateOf(headers) })
  }
  const c = res.data[0]
  const commit = c
    ? {
        at: c.commit.committer?.date ?? c.commit.author?.date ?? '',
        by: c.author?.login ?? c.commit.author?.name ?? undefined,
        sha: c.sha,
      }
    : null
  return { commit, ...rateOf(res.headers as Record<string, unknown>) }
}

type Stored = Record<string, { s: LastCommit | null; t: number }>

const storageKey = (owner: string, repo: string, branch?: string) => `utsushi:last-commit:${owner}/${repo}@${branch ?? ''}`

function loadStored(key: string, now: number): Record<string, LastCommitState> {
  try {
    const raw = sessionStorage.getItem(key)
    if (!raw) return {}
    const out: Record<string, LastCommitState> = {}
    for (const [path, { s, t }] of Object.entries(JSON.parse(raw) as Stored)) if (now - t < CACHE_MS) out[path] = s
    return out
  } catch {
    return {}
  }
}

function store(key: string, path: string, state: LastCommit | null, now: number) {
  try {
    const all = JSON.parse(sessionStorage.getItem(key) ?? '{}') as Stored
    all[path] = { s: state, t: now }
    for (const [p, { t }] of Object.entries(all)) if (now - t >= CACHE_MS) delete all[p]
    sessionStorage.setItem(key, JSON.stringify(all))
  } catch {
    // Storage full or blocked: the answer still shows, it is just asked again next time.
  }
}

/**
 * The last commit per path, asked for on demand. `show(paths)` says which rows are on screen now; once that has
 * stayed put for SETTLE_MS, the ones not known yet are asked. `paused` is true once asking stopped to keep
 * the hourly limit for saving. Changing the repository or branch starts over.
 */
export function useLastCommits(owner: string, repo: string, branch: string | undefined, fetchOne: typeof fetchLastCommit = fetchLastCommit) {
  const key = storageKey(owner, repo, branch)
  const [commits, setCommits] = useState<Record<string, LastCommitState>>(() => loadStored(key, Date.now()))
  const [paused, setPaused] = useState(false)
  /** Paths asked or being asked; a path that left the screen before its turn is not in here. */
  const asked = useRef(new Set<string>())
  const queue = useRef<string[]>([])
  const running = useRef(0)
  const generation = useRef(0)
  const stopped = useRef(false)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const octokit = useRef<Octokit | null>(null)
  const known = useRef<Record<string, LastCommitState>>({})
  known.current = commits

  useEffect(() => {
    generation.current++
    const stored = loadStored(key, Date.now())
    asked.current = new Set(Object.keys(stored))
    queue.current = []
    running.current = 0
    stopped.current = false
    clearTimeout(timer.current)
    octokit.current = null
    setCommits(stored)
    setPaused(false)
    return () => clearTimeout(timer.current)
  }, [key])

  const pump = useCallback(() => {
    const gen = generation.current
    while (!stopped.current && running.current < PARALLEL && queue.current.length > 0) {
      const path = queue.current.shift()!
      running.current++
      octokit.current ??= browserOctokit()
      fetchOne(octokit.current, owner, repo, path, branch)
        .then(
          (a) => ({ state: a.commit as LastCommitState, rate: a as { remaining?: number; limit?: number } }),
          (e: { rate?: { remaining?: number; limit?: number } }) => ({ state: 'error' as const, rate: e?.rate ?? {} }),
        )
        .then(({ state, rate }) => {
          if (gen !== generation.current) return
          running.current--
          if (rate.remaining !== undefined && rate.remaining < (rate.limit ?? 5000) * RESERVE_SHARE) {
            stopped.current = true
            setPaused(true)
          }
          if (state === 'error' && stopped.current) {
            // Refused for the limit: leave it unasked rather than marking the book as failing.
            asked.current.delete(path)
          } else {
            if (state !== 'error') store(key, path, state, Date.now())
            setCommits((prev) => ({ ...prev, [path]: state }))
          }
          pump()
        })
    }
  }, [owner, repo, branch, key, fetchOne])

  const show = useCallback(
    (paths: Iterable<string>) => {
      const onScreen = [...paths]
      // Rows that scrolled away before their turn leave the queue at once and go back to "not asked".
      const here = new Set(onScreen)
      for (const p of queue.current) if (!here.has(p)) asked.current.delete(p)
      queue.current = queue.current.filter((p) => here.has(p))
      clearTimeout(timer.current)
      timer.current = setTimeout(() => {
        for (const p of onScreen) {
          if (asked.current.has(p) || known.current[p] !== undefined) continue
          asked.current.add(p)
          queue.current.push(p)
        }
        pump()
      }, SETTLE_MS)
    },
    [pump],
  )

  return { commits, show, paused }
}
