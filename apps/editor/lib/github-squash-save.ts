// Fold a proofreader's consecutive saves into a single commit.
//
// Each click of "Commit to GitHub" used to add one commit, so a working
// session produced dozens of "Update docs/xxx.xml" commits minutes apart. When
// the branch head is the same person's previous save of the same file, made
// within the window, we replace that commit instead of stacking a new one: the
// new commit takes the previous one's parent and the branch is moved to it.
// One sitting therefore ends up as one commit.
//
// Anything unusual (someone else's commit on top, another file touched, a
// stale blob SHA from the client, the branch moving under us) makes this
// return null, and the caller falls back to an ordinary commit. So the worst
// case is the old behaviour, never a lost commit.

import type { Octokit } from '@octokit/rest'

/** A save within this many minutes of the previous one replaces it. */
export const SQUASH_WINDOW_MINUTES = 60

export interface SquashSaveInput {
  owner: string
  repo: string
  path: string
  content: string
  message: string
  /** Blob SHA of the file the client edited (conflict detection). */
  sha?: string
  /** Target branch name. Defaults to the repository's default branch. */
  branch?: string
  now?: Date
}

export interface SquashSaveResult {
  commitSha: string
  replacedCommitSha: string
}

export async function commitReplacingPreviousSave(
  octokit: Octokit,
  { owner, repo, path, content, message, sha, branch, now = new Date() }: SquashSaveInput,
): Promise<SquashSaveResult | null> {
  const targetBranch = branch || (await octokit.repos.get({ owner, repo })).data.default_branch
  const ref = `heads/${targetBranch}`

  const { data: refData } = await octokit.git.getRef({ owner, repo, ref })
  const headSha = refData.object.sha

  const [{ data: head }, { data: me }] = await Promise.all([
    octokit.repos.getCommit({ owner, repo, ref: headSha }),
    octokit.users.getAuthenticated(),
  ])

  const files = head.files ?? []
  const committedAt = head.commit.committer?.date
  const ageMinutes = committedAt
    ? (now.getTime() - new Date(committedAt).getTime()) / 60000
    : Infinity

  const isPreviousSave =
    head.parents.length === 1 &&
    head.commit.message === message &&
    head.author?.login === me.login &&
    files.length === 1 &&
    files[0].filename === path &&
    // The client must have edited exactly what the head commit holds.
    (!sha || files[0].sha === sha) &&
    ageMinutes >= 0 &&
    ageMinutes <= SQUASH_WINDOW_MINUTES
  if (!isPreviousSave) return null

  const { data: tree } = await octokit.git.createTree({
    owner,
    repo,
    base_tree: head.commit.tree.sha,
    tree: [{ path, mode: '100644', type: 'blob', content }],
  })
  const { data: commit } = await octokit.git.createCommit({
    owner,
    repo,
    message,
    tree: tree.sha,
    parents: [head.parents[0].sha],
  })

  // The ref API has no compare-and-swap, so re-check right before the force
  // update. If anyone pushed in the meantime, leave their commit alone.
  const { data: refNow } = await octokit.git.getRef({ owner, repo, ref })
  if (refNow.object.sha !== headSha) return null

  await octokit.git.updateRef({ owner, repo, ref, sha: commit.sha, force: true })
  return { commitSha: commit.sha, replacedCommitSha: headSha }
}
