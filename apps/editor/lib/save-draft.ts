// Keeping unsaved edits across sign-in (docs/plans/public-trial.md, "As built (save dialog, step 1)").
//
// Signing in leaves the page (GitHub OAuth, then back to the same URL), so edits made while trying the
// editor would be lost. Before leaving, the editor stores the serialized document in sessionStorage; when the
// same file loads again it is restored only if the file on GitHub is still the one the edits started from
// (the blob sha when both sides know it, otherwise a hash of the opened text). Nothing is ever restored over a
// changed file; the user is offered a download instead. Every storage access is guarded: a full or blocked
// storage must never break the editor.

export type DraftEditor = 'ocr' | 'genetic'

export interface DraftTarget {
  owner: string
  repo: string
  /** Empty or undefined means the default branch. */
  branch?: string
  path: string
}

export interface SaveDraft {
  /** The document as the editor would save it. */
  xml: string
  /** Blob sha of the file as opened, when known. */
  baseSha?: string
  /** Hash of the text of the file as opened (see `hashText`). */
  baseHash: string
  savedAt: number
  editor: DraftEditor
}

export type DraftLookup =
  | { status: 'none' }
  /** The file is the one the edits started from; the draft has been removed from storage. */
  | { status: 'restore'; draft: SaveDraft }
  /** The file changed on GitHub meanwhile; the draft stays in storage so it can be downloaded. */
  | { status: 'stale'; draft: SaveDraft }

export const DRAFT_MAX_AGE_MS = 24 * 60 * 60 * 1000

const PREFIX = 'utsushi:draft:'

export function draftKey(t: DraftTarget): string {
  return `${PREFIX}${JSON.stringify([t.owner, t.repo, t.branch ?? '', t.path])}`
}

/** 53-bit string hash (cyrb53); enough to tell "the same text" from "a changed text". */
export function hashText(text: string): string {
  let h1 = 0xdeadbeef
  let h2 = 0x41c6ce57
  for (let i = 0; i < text.length; i++) {
    const ch = text.charCodeAt(i)
    h1 = Math.imul(h1 ^ ch, 2654435761)
    h2 = Math.imul(h2 ^ ch, 1597334677)
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909)
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909)
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16)
}

function storage(): Storage | null {
  try {
    return typeof sessionStorage === 'undefined' ? null : sessionStorage
  } catch {
    return null
  }
}

/** Store a draft. Returns false when it could not be stored (no storage, quota). */
export function storeDraft(
  target: DraftTarget,
  draft: { xml: string; baseText: string; baseSha?: string; editor: DraftEditor },
  now: number = Date.now(),
): boolean {
  try {
    const s = storage()
    if (!s) return false
    const value: SaveDraft = {
      xml: draft.xml,
      ...(draft.baseSha ? { baseSha: draft.baseSha } : {}),
      baseHash: hashText(draft.baseText),
      savedAt: now,
      editor: draft.editor,
    }
    s.setItem(draftKey(target), JSON.stringify(value))
    return true
  } catch {
    return false
  }
}

function isDraft(v: unknown): v is SaveDraft {
  if (!v || typeof v !== 'object') return false
  const d = v as Record<string, unknown>
  return (
    typeof d.xml === 'string' &&
    typeof d.baseHash === 'string' &&
    typeof d.savedAt === 'number' &&
    (d.editor === 'ocr' || d.editor === 'genetic') &&
    (d.baseSha === undefined || typeof d.baseSha === 'string')
  )
}

/** Read a draft without changing anything. Expired or malformed drafts are removed and read as absent. */
export function peekDraft(target: DraftTarget, now: number = Date.now()): SaveDraft | null {
  try {
    const s = storage()
    if (!s) return null
    const raw = s.getItem(draftKey(target))
    if (raw === null) return null
    let parsed: unknown
    try {
      parsed = JSON.parse(raw)
    } catch {
      parsed = null
    }
    if (!isDraft(parsed) || now - parsed.savedAt > DRAFT_MAX_AGE_MS || parsed.savedAt > now + 60_000) {
      s.removeItem(draftKey(target))
      return null
    }
    return parsed
  } catch {
    return null
  }
}

export function removeDraft(target: DraftTarget): void {
  try {
    storage()?.removeItem(draftKey(target))
  } catch {
    // Nothing to do: a draft we cannot remove expires by itself.
  }
}

/**
 * Whether the opened file is the one the draft's edits started from: by blob sha when both are known,
 * otherwise by the hash of the text.
 */
export function draftMatches(draft: SaveDraft, opened: { text: string; sha?: string }): boolean {
  if (draft.baseSha && opened.sha) return draft.baseSha === opened.sha
  return draft.baseHash === hashText(opened.text)
}

/**
 * Look for a draft of the file that was just opened. A matching draft is removed from storage (the caller
 * restores it); a draft of a file that has changed is kept and reported as stale.
 */
export function takeDraft(target: DraftTarget, opened: { text: string; sha?: string }, now: number = Date.now()): DraftLookup {
  const draft = peekDraft(target, now)
  if (!draft) return { status: 'none' }
  if (!draftMatches(draft, opened)) return { status: 'stale', draft }
  removeDraft(target)
  return { status: 'restore', draft }
}
