import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook, waitFor } from '@testing-library/react'
import type { Octokit } from '@octokit/rest'
import { fetchLastCommit, useLastCommits, type LastCommitAnswer } from '@/lib/last-commits'

describe('fetchLastCommit', () => {
  it('asks for one commit on the path and branch, and keeps the committer date, login and calls left', async () => {
    const listCommits = vi.fn(async () => ({
      headers: { 'x-ratelimit-remaining': '4321', 'x-ratelimit-limit': '5000' },
      data: [{ sha: 'abc', author: { login: 'nakamura196' }, commit: { author: { name: 'Satoru', date: '2026-12-01T00:00:00Z' }, committer: { date: '2026-12-02T01:37:00Z' } } }],
    }))
    const octokit = { repos: { listCommits } } as unknown as Octokit
    expect(await fetchLastCommit(octokit, 'o', 'r', 'ms-fr-225', 'books-list')).toEqual({
      commit: { at: '2026-12-02T01:37:00Z', by: 'nakamura196', sha: 'abc' },
      remaining: 4321,
      limit: 5000,
    })
    expect(listCommits).toHaveBeenCalledWith({ owner: 'o', repo: 'r', path: 'ms-fr-225', per_page: 1, sha: 'books-list' })
  })

  it('falls back to the name in the commit, and is null when nothing touches the path', async () => {
    const octokit = {
      repos: {
        listCommits: vi
          .fn()
          .mockResolvedValueOnce({ headers: {}, data: [{ sha: 'x', author: null, commit: { author: { name: 'Local User' }, committer: { date: '2026-12-03T00:00:00Z' } } }] })
          .mockResolvedValueOnce({ headers: {}, data: [] }),
      },
    } as unknown as Octokit
    expect((await fetchLastCommit(octokit, 'o', 'r', 'a.xml')).commit?.by).toBe('Local User')
    expect(await fetchLastCommit(octokit, 'o', 'r', 'b.xml')).toEqual({ commit: null, remaining: undefined, limit: undefined })
  })

  it('puts the limit headers of a refusal on the error', async () => {
    const refusal = Object.assign(new Error('rate limited'), { response: { headers: { 'x-ratelimit-remaining': '0', 'x-ratelimit-limit': '60' } } })
    const octokit = { repos: { listCommits: vi.fn().mockRejectedValue(refusal) } } as unknown as Octokit
    await expect(fetchLastCommit(octokit, 'o', 'r', 'a.xml')).rejects.toMatchObject({ rate: { remaining: 0, limit: 60 } })
  })
})

const answer = (sha: string, remaining = 4000): LastCommitAnswer => ({ commit: { at: '2026-12-01T00:00:00Z', sha }, remaining, limit: 5000 })

describe('useLastCommits', () => {
  beforeEach(() => sessionStorage.clear())

  it('asks each path once, at most 4 at a time, and records failures', async () => {
    let inFlight = 0
    let most = 0
    const fetchOne = vi.fn(async (_o: Octokit, _owner: string, _repo: string, path: string): Promise<LastCommitAnswer> => {
      inFlight++
      most = Math.max(most, inFlight)
      await new Promise((r) => setTimeout(r, 5))
      inFlight--
      if (path === 'bad') throw new Error('500')
      return path === 'none' ? { commit: null } : answer(path)
    })
    const { result } = renderHook(() => useLastCommits('o', 'r', undefined, fetchOne))
    const paths = ['a', 'b', 'c', 'd', 'e', 'f', 'none', 'bad']
    act(() => result.current.show(paths))
    await waitFor(() => expect(Object.keys(result.current.commits)).toHaveLength(paths.length))
    act(() => result.current.show(paths))
    await new Promise((r) => setTimeout(r, 400))
    expect(fetchOne).toHaveBeenCalledTimes(paths.length)
    expect(most).toBeLessThanOrEqual(4)
    expect(result.current.commits.none).toBeNull()
    expect(result.current.commits.bad).toBe('error')
    expect(result.current.commits.a).toMatchObject({ sha: 'a' })
  })

  it('asks only for the rows still on screen once scrolling stops', async () => {
    const fetchOne = vi.fn(async (_o: Octokit, _owner: string, _repo: string, path: string) => answer(path))
    const { result } = renderHook(() => useLastCommits('o', 'r', undefined, fetchOne))
    act(() => result.current.show(['a', 'b']))
    act(() => result.current.show(['c', 'd']))
    act(() => result.current.show(['y', 'z']))
    expect(fetchOne).not.toHaveBeenCalled()
    await waitFor(() => expect(Object.keys(result.current.commits).sort()).toEqual(['y', 'z']))
    expect(fetchOne.mock.calls.map((c) => c[3]).sort()).toEqual(['y', 'z'])
  })

  it('drops queued rows that scrolled away, and asks them again when they come back', async () => {
    const fetchOne = vi.fn(async (_o: Octokit, _owner: string, _repo: string, path: string) => {
      await new Promise((r) => setTimeout(r, 50))
      return answer(path)
    })
    const { result } = renderHook(() => useLastCommits('o', 'r', undefined, fetchOne))
    const first = Array.from({ length: 12 }, (_, i) => `p${i}`)
    act(() => result.current.show(first))
    await waitFor(() => expect(fetchOne).toHaveBeenCalledTimes(4))
    act(() => result.current.show(['q']))
    await waitFor(() => expect(result.current.commits.q).toBeDefined())
    // The 4 in flight finish; the 8 waiting were dropped.
    expect(fetchOne).toHaveBeenCalledTimes(5)
    act(() => result.current.show(['p11']))
    await waitFor(() => expect(result.current.commits.p11).toBeDefined())
  })

  it('stops asking when fewer than a tenth of the hour is left, without marking the rest as failed', async () => {
    const fetchOne = vi
      .fn()
      .mockResolvedValueOnce(answer('a', 300))
      .mockRejectedValue(Object.assign(new Error('403'), { rate: { remaining: 0, limit: 5000 } }))
    const { result } = renderHook(() => useLastCommits('o', 'r', undefined, fetchOne))
    act(() => result.current.show(['a']))
    await waitFor(() => expect(result.current.paused).toBe(true))
    expect(result.current.commits.a).toMatchObject({ sha: 'a' })
    act(() => result.current.show(['b', 'c']))
    await new Promise((r) => setTimeout(r, 400))
    expect(fetchOne).toHaveBeenCalledTimes(1)
    expect(result.current.commits.b).toBeUndefined()
  })

  it('reuses answers kept in this tab for 10 minutes', async () => {
    const fetchOne = vi.fn(async (_o: Octokit, _owner: string, _repo: string, path: string) => answer(path))
    const first = renderHook(() => useLastCommits('o', 'r', 'main', fetchOne))
    act(() => first.result.current.show(['a']))
    await waitFor(() => expect(first.result.current.commits.a).toBeDefined())
    first.unmount()

    const again = renderHook(() => useLastCommits('o', 'r', 'main', fetchOne))
    expect(again.result.current.commits.a).toMatchObject({ sha: 'a' })
    act(() => again.result.current.show(['a']))
    await new Promise((r) => setTimeout(r, 400))
    expect(fetchOne).toHaveBeenCalledTimes(1)

    const other = renderHook(() => useLastCommits('o', 'r', 'dev', fetchOne))
    expect(other.result.current.commits.a).toBeUndefined()
  })
})
