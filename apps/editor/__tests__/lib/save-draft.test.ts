import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DRAFT_MAX_AGE_MS, draftKey, draftMatches, hashText, peekDraft, removeDraft, storeDraft, takeDraft } from '@/lib/save-draft'

const target = { owner: 'o', repo: 'r', path: 'a/b.xml' }
const base = '<TEI>base</TEI>'
const draft = { xml: '<TEI>edited</TEI>', baseText: base, baseSha: 'sha-1', editor: 'ocr' as const }

beforeEach(() => sessionStorage.clear())
afterEach(() => vi.restoreAllMocks())

describe('save-draft', () => {
  it('keys by owner, repo, branch and path', () => {
    expect(draftKey(target)).not.toBe(draftKey({ ...target, branch: 'dev' }))
    expect(draftKey({ ...target, branch: '' })).toBe(draftKey(target))
    expect(draftKey(target)).not.toBe(draftKey({ ...target, path: 'a/c.xml' }))
  })

  it('stores a draft and restores it when the sha matches, then removes it', () => {
    expect(storeDraft(target, draft, 1000)).toBe(true)
    const got = takeDraft(target, { text: base, sha: 'sha-1' }, 2000)
    expect(got.status).toBe('restore')
    if (got.status === 'restore') expect(got.draft.xml).toBe('<TEI>edited</TEI>')
    expect(takeDraft(target, { text: base, sha: 'sha-1' }, 2000)).toEqual({ status: 'none' })
  })

  it('compares the text hash when the sha is unknown on either side', () => {
    storeDraft(target, { ...draft, baseSha: undefined }, 1000)
    expect(takeDraft(target, { text: base }, 1500).status).toBe('restore')
    storeDraft(target, draft, 1000)
    expect(takeDraft(target, { text: base }, 1500).status).toBe('restore')
  })

  it('reports a changed file as stale and keeps the draft', () => {
    storeDraft(target, draft, 1000)
    expect(takeDraft(target, { text: '<TEI>other</TEI>', sha: 'sha-2' }, 1500).status).toBe('stale')
    expect(peekDraft(target, 1500)).not.toBeNull()
    expect(takeDraft(target, { text: '<TEI>other</TEI>' }, 1500).status).toBe('stale')
    removeDraft(target)
    expect(peekDraft(target, 1500)).toBeNull()
  })

  it('ignores and removes drafts older than 24 hours', () => {
    storeDraft(target, draft, 1000)
    expect(takeDraft(target, { text: base, sha: 'sha-1' }, 1000 + DRAFT_MAX_AGE_MS + 1)).toEqual({ status: 'none' })
    expect(sessionStorage.getItem(draftKey(target))).toBeNull()
  })

  it('treats a malformed entry as absent', () => {
    sessionStorage.setItem(draftKey(target), '{not json')
    expect(peekDraft(target)).toBeNull()
    sessionStorage.setItem(draftKey(target), JSON.stringify({ xml: 1 }))
    expect(peekDraft(target)).toBeNull()
    expect(sessionStorage.getItem(draftKey(target))).toBeNull()
  })

  it('never throws when storage throws', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError')
    })
    expect(storeDraft(target, draft)).toBe(false)
    vi.restoreAllMocks()
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked')
    })
    vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => {
      throw new Error('blocked')
    })
    expect(peekDraft(target)).toBeNull()
    expect(takeDraft(target, { text: base })).toEqual({ status: 'none' })
    expect(() => removeDraft(target)).not.toThrow()
  })

  it('hashes differently for different text', () => {
    expect(hashText('a')).not.toBe(hashText('b'))
    expect(hashText('same')).toBe(hashText('same'))
    expect(draftMatches({ xml: '', baseHash: hashText('x'), savedAt: 0, editor: 'ocr' }, { text: 'x' })).toBe(true)
  })
})
