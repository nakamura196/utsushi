// Ticking rows of the canvas list: one box, or a range with Shift (docs/plans/workflow-status.md, Stage 5b). Pure.

/**
 * The selection after a click on the box of `key`.
 * - Without Shift: the box is set to `checked` and becomes the anchor.
 * - With Shift and an anchor that is still on the list: every row between the anchor and `key` (both included) is set
 *   to `checked`; the anchor stays where it was (as in a mail list), so a range can be stretched.
 * `order` is the rows as shown (after filtering), so a range never takes in rows that are hidden.
 */
export function clickSelect(
  selected: ReadonlySet<string>,
  anchor: string | null,
  order: readonly string[],
  key: string,
  checked: boolean,
  shift: boolean,
): { selected: Set<string>; anchor: string } {
  const next = new Set(selected)
  const a = shift && anchor !== null ? order.indexOf(anchor) : -1
  const b = order.indexOf(key)
  if (a >= 0 && b >= 0) {
    const [from, to] = a <= b ? [a, b] : [b, a]
    for (let i = from; i <= to; i++) {
      if (checked) next.add(order[i])
      else next.delete(order[i])
    }
    return { selected: next, anchor: anchor as string }
  }
  if (checked) next.add(key)
  else next.delete(key)
  return { selected: next, anchor: key }
}

/** The selected rows that are shown, in the order shown (rows hidden by a filter are not touched or counted). */
export function selectedInOrder(selected: ReadonlySet<string>, order: readonly string[]): string[] {
  return order.filter((k) => selected.has(k))
}

/** "Select all" over the rows shown: sets or clears them, keeps ticks on hidden rows. */
export function setAllShown(selected: ReadonlySet<string>, order: readonly string[], checked: boolean): Set<string> {
  const next = new Set(selected)
  for (const k of order) {
    if (checked) next.add(k)
    else next.delete(k)
  }
  return next
}
