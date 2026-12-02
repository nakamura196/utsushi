import type { Octokit } from '@octokit/rest'
import { commitReplacingPreviousSave } from '@/lib/github-squash-save'

const NOW = new Date('2026-09-18T10:00:00Z')
const PATH = 'docs/014-06.xml'
const MESSAGE = 'docs/014-06.xml を更新'

interface HeadOverrides {
  login?: string
  message?: string
  files?: { filename: string; sha: string }[]
  parents?: { sha: string }[]
  date?: string
}

function fakeOctokit(head: HeadOverrides = {}, refShas: string[] = ['HEAD', 'HEAD']) {
  const refs = [...refShas]
  const octokit = {
    repos: {
      get: vi.fn().mockResolvedValue({ data: { default_branch: 'main' } }),
      getCommit: vi.fn().mockResolvedValue({
        data: {
          parents: head.parents ?? [{ sha: 'PARENT' }],
          author: { login: head.login ?? 'proofreader' },
          files: head.files ?? [{ filename: PATH, sha: 'BLOB' }],
          commit: {
            message: head.message ?? MESSAGE,
            tree: { sha: 'HEADTREE' },
            committer: { date: head.date ?? '2026-09-18T09:52:00Z' },
          },
        },
      }),
    },
    users: {
      getAuthenticated: vi.fn().mockResolvedValue({ data: { login: 'proofreader' } }),
    },
    git: {
      getRef: vi.fn().mockImplementation(async () => ({
        data: { object: { sha: refs.shift() } },
      })),
      createTree: vi.fn().mockResolvedValue({ data: { sha: 'NEWTREE' } }),
      createCommit: vi.fn().mockResolvedValue({ data: { sha: 'NEWCOMMIT' } }),
      updateRef: vi.fn().mockResolvedValue({ data: {} }),
    },
  }
  return octokit
}

const input = {
  owner: 'toyo-bunko',
  repo: 'toyo_urenja_tei',
  path: PATH,
  content: '<TEI>edited</TEI>',
  message: MESSAGE,
  sha: 'BLOB',
  now: NOW,
}

function run(octokit: ReturnType<typeof fakeOctokit>, overrides = {}) {
  return commitReplacingPreviousSave(octokit as unknown as Octokit, { ...input, ...overrides })
}

describe('commitReplacingPreviousSave', () => {
  it('replaces the previous save: same parent, new tree, forced ref update', async () => {
    const octokit = fakeOctokit()
    await expect(run(octokit)).resolves.toEqual({
      commitSha: 'NEWCOMMIT',
      replacedCommitSha: 'HEAD',
    })
    expect(octokit.git.createTree).toHaveBeenCalledWith(
      expect.objectContaining({
        base_tree: 'HEADTREE',
        tree: [{ path: PATH, mode: '100644', type: 'blob', content: '<TEI>edited</TEI>' }],
      }),
    )
    expect(octokit.git.createCommit).toHaveBeenCalledWith(
      expect.objectContaining({ message: MESSAGE, tree: 'NEWTREE', parents: ['PARENT'] }),
    )
    expect(octokit.git.updateRef).toHaveBeenCalledWith(
      expect.objectContaining({ ref: 'heads/main', sha: 'NEWCOMMIT', force: true }),
    )
  })

  it.each<[string, HeadOverrides]>([
    ['someone else made the head commit', { login: 'other' }],
    ['the head commit is a different kind of change', { message: 'Fix typo' }],
    ['the head commit touches another file', { files: [{ filename: 'docs/014-07.xml', sha: 'X' }] }],
    ['the head commit touches several files', {
      files: [{ filename: PATH, sha: 'BLOB' }, { filename: 'README.md', sha: 'R' }],
    }],
    ['the head commit is a merge', { parents: [{ sha: 'A' }, { sha: 'B' }] }],
    ['the previous save is more than 60 minutes old', { date: '2026-09-18T08:59:00Z' }],
  ])('makes a normal commit when %s', async (_label, head) => {
    const octokit = fakeOctokit(head)
    await expect(run(octokit)).resolves.toBeNull()
    expect(octokit.git.updateRef).not.toHaveBeenCalled()
  })

  it('squashes a save exactly 60 minutes after the previous one', async () => {
    const octokit = fakeOctokit({ date: '2026-09-18T09:00:00Z' })
    await expect(run(octokit)).resolves.not.toBeNull()
  })

  it('makes a normal commit when the client edited an older version', async () => {
    const octokit = fakeOctokit()
    await expect(run(octokit, { sha: 'STALE' })).resolves.toBeNull()
    expect(octokit.git.createCommit).not.toHaveBeenCalled()
  })

  it('leaves the branch alone if it moved while the commit was built', async () => {
    const octokit = fakeOctokit({}, ['HEAD', 'SOMEONE_ELSE'])
    await expect(run(octokit)).resolves.toBeNull()
    expect(octokit.git.updateRef).not.toHaveBeenCalled()
  })

  it('targets the specified branch without touching the default branch', async () => {
    const octokit = fakeOctokit()
    await expect(run(octokit, { branch: 'feat/ocr-trial' })).resolves.toEqual({
      commitSha: 'NEWCOMMIT',
      replacedCommitSha: 'HEAD',
    })
    expect(octokit.repos.get).not.toHaveBeenCalled()
    expect(octokit.git.getRef).toHaveBeenCalledWith(expect.objectContaining({ ref: 'heads/feat/ocr-trial' }))
    expect(octokit.git.updateRef).toHaveBeenCalledWith(
      expect.objectContaining({ ref: 'heads/feat/ocr-trial', sha: 'NEWCOMMIT', force: true }),
    )
  })
})
