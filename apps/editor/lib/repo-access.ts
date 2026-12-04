'use client'

// Whether the signed-in user can write to a repository (docs/plans/public-trial.md, C).
//
// GitHub tells us in `permissions.push` of `GET /repos/{owner}/{repo}`. Without it the user
// learned only when a save failed. When the answer is "no", the screens show the trial banner and
// keep every write disabled; editing in memory still works.
//
// Unknown (still loading, or the request failed) is treated as writable, so a slow or failed
// check never blocks the daily signed-in use; the save itself still reports a real failure.

import { useEffect, useState } from 'react'
import type { Octokit } from '@octokit/rest'
import { browserOctokit } from '@/lib/github-routes'
import { useSession } from '@/lib/session'

export interface RepoAccess {
  /** False only when GitHub said the user cannot push (or nobody is signed in). */
  canWrite: boolean
  /** A GitHub template repository: offer "Use this template". */
  isTemplate: boolean
}

interface RepoFields {
  permissions?: { push?: boolean } | null
  is_template?: boolean | null
}

/**
 * Pure: the access a `GET /repos` answer gives. Signed out: read only. Signed in, only an explicit
 * `push: false` means read only; an answer without `permissions` is not taken as a "no".
 */
export function accessFromRepo(data: RepoFields, signedIn: boolean): RepoAccess {
  return {
    canWrite: signedIn && data.permissions?.push !== false,
    isTemplate: data.is_template === true,
  }
}

// One request per repository and user for the page's life; every screen of the repository shares it.
const cache = new Map<string, Promise<RepoAccess | null>>()

export function fetchRepoAccess(
  owner: string,
  repo: string,
  signedIn: boolean,
  octokit: Octokit = browserOctokit(),
): Promise<RepoAccess | null> {
  return octokit.repos.get({ owner, repo }).then(
    ({ data }) => accessFromRepo(data, signedIn),
    () => null,
  )
}

/** For tests. */
export function clearRepoAccessCache() {
  cache.clear()
}

/**
 * The access to `owner/repo` for the current user; `null` while unknown.
 * Callers disable writes only on `canWrite === false`.
 */
export function useRepoAccess(owner?: string, repo?: string): RepoAccess | null {
  const { data: session, status } = useSession()
  const login = session?.user.login ?? ''
  const key = owner && repo && status !== 'loading' ? `${login}\n${owner}/${repo}` : ''
  const [state, setState] = useState<{ key: string; access: RepoAccess | null }>({ key: '', access: null })

  useEffect(() => {
    if (!key || !owner || !repo) return
    let p = cache.get(key)
    if (!p) {
      // Signed out this goes to api.github.com directly (lib/github-anonymous.ts); a failure is read only.
      p = fetchRepoAccess(owner, repo, !!login).then((a) => a ?? (login ? null : { canWrite: false, isTemplate: false }))
      cache.set(key, p)
      // A failed check is not remembered, so the next screen asks again.
      p.then((a) => a === null && cache.delete(key))
    }
    let cancelled = false
    p.then((access) => !cancelled && setState({ key, access }))
    return () => {
      cancelled = true
    }
  }, [key, owner, repo, login])

  return state.key === key ? state.access : null
}

/** True when writes must stay off. */
export function isReadOnly(access: RepoAccess | null): boolean {
  return access?.canWrite === false
}
