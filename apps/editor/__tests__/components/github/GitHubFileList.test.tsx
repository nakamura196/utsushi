import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { GitHubFileList } from '@/components/github/GitHubFileList'
import type { GitHubRepo } from '@/components/github/GitHubRepoList'
import { fetchGitHubAPI } from '@/lib/github-fetch'

vi.mock('@/lib/github-fetch', () => ({ fetchGitHubAPI: vi.fn() }))

const mockReplace = vi.fn()
vi.mock('@/src/navigation', () => ({
  useRouter: () => ({ replace: mockReplace }),
  usePathname: () => '/ja/github',
  useSearchParams: () => new URLSearchParams(),
}))

const mockedFetch = vi.mocked(fetchGitHubAPI)

const repo: GitHubRepo = {
  id: 1,
  name: 'toyo_urenja_tei',
  fullName: 'toyo-bunko/toyo_urenja_tei',
  owner: 'toyo-bunko',
  defaultBranch: 'main',
  private: false,
  updatedAt: '2026-12-01T00:00:00Z',
}

function jsonResponse(data: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => data,
  } as Response
}

function setupDefaultApi() {
  mockedFetch.mockImplementation(async (input) => {
    const url = new URL(String(input), 'http://localhost')
    if (url.pathname === '/api/github/branches') {
      return jsonResponse({
        defaultBranch: 'main',
        branches: [
          { name: 'main', protected: true },
          { name: 'feat/ocr-trial', protected: false },
        ],
      })
    }
    if (url.pathname === '/api/github/files') {
      const ref = url.searchParams.get('ref')
      const files =
        ref === 'feat/ocr-trial'
          ? [{ name: 'trial.xml', path: 'trial.xml', type: 'file', size: 120 }]
          : [{ name: '001-01.xml', path: '001-01.xml', type: 'file', size: 240 }]
      return jsonResponse({ type: 'directory', files, totalFiles: files.length, truncated: false })
    }
    return jsonResponse({ error: 'Not Found' }, 404)
  })
}

beforeEach(() => {
  mockedFetch.mockReset()
  mockReplace.mockReset()
  setupDefaultApi()
})

describe('GitHubFileList — branch selection and isolation', () => {
  it('fetches default branch without ref param when branch is omitted', async () => {
    render(<GitHubFileList repo={repo} onFileSelect={vi.fn()} onBranchChange={vi.fn()} />)

    expect(await screen.findByText('001-01.xml')).toBeInTheDocument()
    const fileCall = mockedFetch.mock.calls.find(([u]) => String(u).startsWith('/api/github/files'))
    expect(fileCall).toBeDefined()
    const url = new URL(String(fileCall![0]), 'http://localhost')
    expect(url.searchParams.has('ref')).toBe(false)
  })

  it('passes ref param when branch is specified and switches via dropdown', async () => {
    const onBranchChange = vi.fn()
    render(
      <GitHubFileList
        repo={repo}
        branch="feat/ocr-trial"
        onBranchChange={onBranchChange}
        onFileSelect={vi.fn()}
      />,
    )

    expect(await screen.findByText('trial.xml')).toBeInTheDocument()
    const select = (await screen.findByTestId('github-branch-select')) as HTMLSelectElement
    expect(select.value).toBe('feat/ocr-trial')

    // Switching back to the default branch passes undefined to keep the URL clean.
    fireEvent.change(select, { target: { value: 'main' } })
    expect(onBranchChange).toHaveBeenCalledWith(undefined)

    // Switching to a non-default branch passes its name.
    fireEvent.change(select, { target: { value: 'feat/ocr-trial' } })
    expect(onBranchChange).toHaveBeenCalledWith('feat/ocr-trial')
  })

  it('does not refetch branches when parent re-renders with a new callback reference', async () => {
    const { rerender } = render(
      <GitHubFileList repo={repo} onFileSelect={vi.fn()} onBranchChange={() => {}} />,
    )

    await screen.findByTestId('github-branch-select')
    const countAfterMount = mockedFetch.mock.calls.filter(([u]) =>
      String(u).startsWith('/api/github/branches'),
    ).length
    expect(countAfterMount).toBe(1)

    rerender(<GitHubFileList repo={repo} onFileSelect={vi.fn()} onBranchChange={() => {}} />)
    await waitFor(() => {
      const countAfterRerender = mockedFetch.mock.calls.filter(([u]) =>
        String(u).startsWith('/api/github/branches'),
      ).length
      expect(countAfterRerender).toBe(1)
    })
  })
})
