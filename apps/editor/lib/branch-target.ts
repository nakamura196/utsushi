/**
 * The branch the user is currently working on, tied to the repository it
 * belongs to. Dialogs that let the user pick any repository use this so that
 * a write into the *same* repository stays on that branch, while a write into
 * a different repository goes to that repository's default branch.
 */
export interface BranchTarget {
  owner: string
  repo: string
  branch: string
}

/** The branch to use for `owner/repo`, or undefined for the default branch. */
export function branchFor(
  target: BranchTarget | undefined,
  owner: string,
  repo: string,
): string | undefined {
  if (!target || !target.branch) return undefined
  return target.owner === owner && target.repo === repo ? target.branch : undefined
}
