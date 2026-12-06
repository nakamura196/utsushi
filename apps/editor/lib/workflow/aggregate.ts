// The value shown for a book from the values of its canvases (docs/plans/workflow-status.md, "Model").

export type AssigneeAggregate =
  | { kind: 'none' }
  | { kind: 'one'; name: string }
  | { kind: 'several' }

/**
 * One name when every canvas has the same assignee (case-insensitive, as GitHub logins are), "none" when no canvas
 * has one, otherwise "several". A canvas with nobody counts as a value of its own: some assigned and some not is
 * "several". An empty list is "none".
 */
export function aggregateAssignee(values: readonly (string | undefined)[]): AssigneeAggregate {
  if (values.length === 0) return { kind: 'none' }
  const first = values[0]
  const same = values.every((v) => (v ?? '').toLowerCase() === (first ?? '').toLowerCase())
  if (same) return first ? { kind: 'one', name: first } : { kind: 'none' }
  return { kind: 'several' }
}
