import { describe, expect, it, vi } from 'vitest'
import type { Octokit } from '@octokit/rest'
import { accessFromRepo, fetchRepoAccess, isReadOnly } from '@/lib/repo-access'

describe('accessFromRepo', () => {
  it('is read only when signed out or when GitHub says no push', () => {
    expect(accessFromRepo({ permissions: { push: true } }, true).canWrite).toBe(true)
    expect(accessFromRepo({ permissions: { push: false } }, true).canWrite).toBe(false)
    // Signed in, an answer without permissions is not a "no" (writes stay on; a failed save still reports).
    expect(accessFromRepo({}, true).canWrite).toBe(true)
    // Signed out nothing can be saved, whatever the answer says.
    expect(accessFromRepo({}, false).canWrite).toBe(false)
    expect(accessFromRepo({ permissions: { push: true } }, false).canWrite).toBe(false)
  })

  it('reads is_template', () => {
    expect(accessFromRepo({ is_template: true }, false).isTemplate).toBe(true)
    expect(accessFromRepo({ is_template: null }, false).isTemplate).toBe(false)
  })
})

describe('fetchRepoAccess', () => {
  const octokitWith = (get: () => Promise<unknown>) => ({ repos: { get: vi.fn(get) } }) as unknown as Octokit

  it('asks GET /repos/{owner}/{repo}', async () => {
    const octokit = octokitWith(async () => ({ data: { permissions: { push: false }, is_template: true } }))
    await expect(fetchRepoAccess('o', 'r', true, octokit)).resolves.toEqual({ canWrite: false, isTemplate: true })
    expect(octokit.repos.get).toHaveBeenCalledWith({ owner: 'o', repo: 'r' })
  })

  it('is unknown (null) when the request fails, so writes stay enabled', async () => {
    const access = await fetchRepoAccess('o', 'r', true, octokitWith(async () => Promise.reject(new Error('500'))))
    expect(access).toBeNull()
    expect(isReadOnly(access)).toBe(false)
  })
})

describe('isReadOnly', () => {
  it('is true only on a known "no"', () => {
    expect(isReadOnly(null)).toBe(false)
    expect(isReadOnly({ canWrite: true, isTemplate: false })).toBe(false)
    expect(isReadOnly({ canWrite: false, isTemplate: false })).toBe(true)
  })
})
