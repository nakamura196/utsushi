import { fetchGitHubAPI, onSignInAgain } from '@/lib/github-fetch'
import { handleGitHubRoute } from '@/lib/github-routes'
import { signIn, signOut } from '@/lib/session'

vi.mock('@/lib/github-routes', () => ({ handleGitHubRoute: vi.fn() }))
vi.mock('@/lib/session', () => ({ signIn: vi.fn(), signOut: vi.fn(async () => undefined) }))

describe('a dead token', () => {
  beforeEach(() => {
    vi.mocked(signIn).mockClear()
    vi.mocked(signOut).mockClear()
    const body = { json: async () => ({ code: 'TOKEN_INVALID' }) }
    vi.mocked(handleGitHubRoute).mockResolvedValue({ status: 401, clone: () => body, ...body } as unknown as Response)
  })

  it.each([
    [true, 1],
    [false, 0],
  ])('with unsaved work kept: %s, goes to the sign-in %i times', async (kept, times) => {
    const stop = onSignInAgain(() => kept)
    expect((await fetchGitHubAPI('/api/github/files')).status).toBe(401)
    stop()
    expect(signOut).toHaveBeenCalledTimes(times)
    expect(signIn).toHaveBeenCalledTimes(times)
  })
})
