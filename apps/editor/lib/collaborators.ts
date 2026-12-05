// Who can be chosen as an assignee: the repository's collaborators (docs/plans/workflow-status.md (c)).
// Needs push access, which every assigner has. When the list cannot be read (no access, network), the list is
// empty and free text still works. One read per repository per page load.

import type { Octokit } from '@octokit/rest'
import { browserOctokit } from '@/lib/github-routes'

const cache = new Map<string, Promise<string[]>>()

/** Logins of the repository's collaborators, sorted; `[]` when they cannot be listed. */
export function listCollaborators(owner: string, repo: string, octokit: Octokit = browserOctokit()): Promise<string[]> {
  const key = `${owner.toLowerCase()}/${repo.toLowerCase()}`
  const hit = cache.get(key)
  if (hit) return hit
  const p = octokit
    .paginate(octokit.repos.listCollaborators, { owner, repo, per_page: 100 })
    .then((rows) => rows.map((r) => r.login).sort((a, b) => a.localeCompare(b)))
    .catch(() => {
      cache.delete(key) // try again next time
      return [] as string[]
    })
  cache.set(key, p)
  return p
}
