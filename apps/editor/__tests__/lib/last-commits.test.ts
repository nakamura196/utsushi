import { describe, expect, it, vi } from 'vitest'
import { act, renderHook, waitFor } from '@testing-library/react'
import type { Octokit } from '@octokit/rest'
import { fetchLastCommit, useLastCommits, type LastCommit } from '@/lib/last-commits'

describe('fetchLastCommit', () => {
  it('asks for one commit on the path and branch, and keeps the committer date and login', async () => {
    const listCommits = vi.fn(async () => ({
      data: [{ sha: 'abc', author: { login: 'nakamura196' }, commit: { author: { name: 'Satoru', date: '2026-12-01T00:00:00Z' }, committer: { date: '2026-12-02T01:37:00Z' } } }],
    }))
    const octokit = { repos: { listCommits } } as unknown as Octokit
    expect(await fetchLastCommit(octokit, 'o', 'r', 'ms-fr-225', 'books-list')).toEqual({ at: '2026-12-02T01:37:00Z', by: 'nakamura196', sha: 'abc' })
    expect(listCommits).toHaveBeenCalledWith({ owner: 'o', repo: 'r', path: 'ms-fr-225', per_page: 1, sha: 'books-list' })
  })

  it('falls back to the name in the commit, and is null when nothing touches the path', async () => {
    const octokit = {
      repos: {
        listCommits: vi
          .fn()
          .mockResolvedValueOnce({ data: [{ sha: 'x', author: null, commit: { author: { name: 'Local User' }, committer: { date: '2026-12-03T00:00:00Z' } } }] })
          .mockResolvedValueOnce({ data: [] }),
      },
    } as unknown as Octokit
    expect((await fetchLastCommit(octokit, 'o', 'r', 'a.xml'))?.by).toBe('Local User')
    expect(await fetchLastCommit(octokit, 'o', 'r', 'b.xml')).toBeNull()
  })
})

describe('useLastCommits', () => {
  it('asks each path once, at most 4 at a time, and records failures', async () => {
    let inFlight = 0
    let most = 0
    const fetchOne = vi.fn(async (_o: Octokit, _owner: string, _repo: string, path: string): Promise<LastCommit | null> => {
      inFlight++
      most = Math.max(most, inFlight)
      await new Promise((r) => setTimeout(r, 5))
      inFlight--
      if (path === 'bad') throw new Error('403')
      return path === 'none' ? null : { at: '2026-12-01T00:00:00Z', sha: path }
    })
    const { result } = renderHook(() => useLastCommits('o', 'r', undefined, fetchOne))
    const paths = ['a', 'b', 'c', 'd', 'e', 'f', 'none', 'bad']
    act(() => result.current.request(paths))
    act(() => result.current.request(['a', 'b']))
    await waitFor(() => expect(Object.keys(result.current.commits)).toHaveLength(paths.length))
    expect(fetchOne).toHaveBeenCalledTimes(paths.length)
    expect(most).toBeLessThanOrEqual(4)
    expect(result.current.commits.none).toBeNull()
    expect(result.current.commits.bad).toBe('error')
    expect(result.current.commits.a).toMatchObject({ sha: 'a' })
  })
})
