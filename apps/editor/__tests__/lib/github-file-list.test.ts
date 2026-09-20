// A directory holding more than 1,000 files used to lose everything past the
// 1,000th entry: GitHub's contents API truncates there without saying so, and
// the tree-API fallback both fired only on an error and re-imposed the same cap.
// On toyo_urenja_tei that hid every 函冊 from 144-07 onwards.

import { NextRequest } from 'next/server'

const OVER_CAP = 2391
const DOC_NAMES = Array.from(
  { length: OVER_CAP },
  (_, i) => `doc-${String(i).padStart(4, '0')}.xml`,
)

const ROOT_TREE = 'ROOT_TREE_SHA'
const DOCS_TREE = 'DOCS_TREE_SHA'

/** An Octokit whose `docs/` directory holds OVER_CAP files, with the contents
 *  API truncating at 1,000 exactly as GitHub's does. */
function fakeOctokit() {
  return {
    repos: {
      get: jest.fn().mockResolvedValue({ data: { default_branch: 'main' } }),
      getContent: jest.fn().mockResolvedValue({
        data: DOC_NAMES.slice(0, 1000).map((name) => ({
          name,
          path: `docs/${name}`,
          type: 'file',
          size: 42,
          sha: `blob-${name}`,
        })),
      }),
    },
    git: {
      getRef: jest.fn().mockResolvedValue({ data: { object: { sha: 'COMMIT_SHA' } } }),
      getCommit: jest.fn().mockResolvedValue({ data: { tree: { sha: ROOT_TREE } } }),
      getTree: jest.fn().mockImplementation(async ({ tree_sha, recursive }) => {
        if (tree_sha === ROOT_TREE) {
          // A non-recursive root tree holds only the repository's top level.
          const top = [
            { path: 'apps', type: 'tree', sha: 'APPS_TREE' },
            { path: 'docs', type: 'tree', sha: DOCS_TREE },
            { path: 'README.md', type: 'blob', sha: 'blob-readme', size: 7 },
          ]
          if (!recursive) return { data: { tree: top, truncated: false } }
          return {
            data: {
              tree: [
                ...top,
                ...DOC_NAMES.map((name) => ({
                  path: `docs/${name}`,
                  type: 'blob',
                  sha: `blob-${name}`,
                  size: 42,
                })),
              ],
              truncated: false,
            },
          }
        }
        if (tree_sha === DOCS_TREE) {
          // Entries inside a subtree carry basenames, not full paths.
          return {
            data: {
              tree: DOC_NAMES.map((name) => ({
                path: name,
                type: 'blob',
                sha: `blob-${name}`,
                size: 42,
              })),
              truncated: false,
            },
          }
        }
        throw new Error(`unexpected tree_sha: ${tree_sha}`)
      }),
    },
  }
}

let octokit = fakeOctokit()

jest.mock('@octokit/rest', () => ({
  Octokit: jest.fn(() => octokit),
}))
jest.mock('next-auth', () => ({
  getServerSession: jest.fn().mockResolvedValue({ accessToken: 'TOKEN' }),
}))
jest.mock('@/lib/auth', () => ({ authOptions: {} }))

import { GitHubTreeAPI } from '@/lib/github-tree-api'
import { GET } from '@/app/api/github/files/route'

beforeEach(() => {
  octokit = fakeOctokit()
})

describe('GitHubTreeAPI.getFiles', () => {
  it('lists every direct child of a directory, not just the first 1,000', async () => {
    const files = await new GitHubTreeAPI('TOKEN').getFiles('toyo-bunko', 'repo', 'docs')

    expect(files).toHaveLength(OVER_CAP)
    expect(files[0]).toEqual({
      name: DOC_NAMES[0],
      path: `docs/${DOC_NAMES[0]}`,
      type: 'file',
      size: 42,
      sha: `blob-${DOC_NAMES[0]}`,
    })
    // The entry past the cap is the whole point of the fix.
    expect(files[1000].path).toBe(`docs/${DOC_NAMES[1000]}`)
  })

  it('resolves the directory subtree instead of filtering the root tree', async () => {
    await new GitHubTreeAPI('TOKEN').getFiles('toyo-bunko', 'repo', 'docs')

    const shas = octokit.git.getTree.mock.calls.map(([args]) => args.tree_sha)
    expect(shas).toEqual([ROOT_TREE, DOCS_TREE])
    expect(octokit.git.getTree).not.toHaveBeenCalledWith(
      expect.objectContaining({ recursive: '1' }),
    )
  })

  it('keeps full paths when reading the tree recursively', async () => {
    const files = await new GitHubTreeAPI('TOKEN').getFiles('toyo-bunko', 'repo', 'docs', true)

    expect(files).toHaveLength(OVER_CAP)
    expect(files.every((f) => f.path.startsWith('docs/'))).toBe(true)
  })
})

describe('GET /api/github/files', () => {
  async function listDocs() {
    const res = await GET(
      new NextRequest('http://localhost/api/github/files?owner=toyo-bunko&repo=repo&path=docs'),
    )
    return res.json()
  }

  it('falls back to the tree API when the listing lands on the 1,000 cap', async () => {
    const body = await listDocs()

    expect(body.method).toBe('tree-api')
    expect(body.totalFiles).toBe(OVER_CAP)
    expect(body.truncated).toBe(false)
    expect(body.files.map((f: { name: string }) => f.name)).toContain(DOC_NAMES[OVER_CAP - 1])
  })

  it('uses the contents API for a directory that fits under the cap', async () => {
    octokit.repos.getContent.mockResolvedValue({
      data: DOC_NAMES.slice(0, 999).map((name) => ({
        name,
        path: `docs/${name}`,
        type: 'file',
        size: 42,
        sha: `blob-${name}`,
      })),
    })

    const body = await listDocs()

    expect(body.method).toBe('contents-api')
    expect(body.totalFiles).toBe(999)
    expect(octokit.git.getTree).not.toHaveBeenCalled()
  })
})
