import { GET } from '@/app/api/github/search/route'
import { NextRequest } from 'next/server'
import { getServerSession } from 'next-auth'
import { GitHubTreeAPI } from '@/lib/github-tree-api'

// Mock dependencies
jest.mock('next-auth')
jest.mock('@/lib/github-tree-api')
jest.mock('@/lib/auth', () => ({
  authOptions: {}
}))

describe('/api/github/search', () => {
  const mockGetServerSession = getServerSession as jest.MockedFunction<typeof getServerSession>
  const mockGetFiles = jest.fn()

  beforeEach(() => {
    jest.clearAllMocks()
    ;(GitHubTreeAPI as jest.Mock).mockImplementation(() => ({
      getFiles: mockGetFiles,
    }))
  })

  it('returns 401 when not authenticated', async () => {
    mockGetServerSession.mockResolvedValueOnce(null)

    const request = new NextRequest('http://localhost:3000/api/github/search?owner=test&repo=repo&q=query')
    const response = await GET(request)
    const data = await response.json()

    expect(response.status).toBe(401)
    expect(data.error).toBe('Unauthorized')
  })

  it('returns 400 when missing required parameters', async () => {
    mockGetServerSession.mockResolvedValueOnce({
      accessToken: 'test-token',
      user: { email: 'test@example.com' },
    } as any)

    const request = new NextRequest('http://localhost:3000/api/github/search?owner=test')
    const response = await GET(request)
    const data = await response.json()

    expect(response.status).toBe(400)
    expect(data.error).toBe('Owner, repo, and query are required')
  })

  it('searches files successfully with partial matching', async () => {
    mockGetServerSession.mockResolvedValueOnce({
      accessToken: 'test-token',
      user: { email: 'test@example.com' },
    } as any)

    const allFiles = [
      { path: 'file001.xml', name: 'file001.xml', type: 'file' },
      { path: 'file002.xml', name: 'file002.xml', type: 'file' },
      { path: 'test.xml', name: 'test.xml', type: 'file' },
      { path: 'folder/file001.txt', name: 'file001.txt', type: 'file' },
      { path: 'folder', name: 'folder', type: 'dir' },
    ]

    mockGetFiles.mockResolvedValueOnce(allFiles)

    const request = new NextRequest('http://localhost:3000/api/github/search?owner=test&repo=repo&q=001&extension=xml')
    const response = await GET(request)
    const data = await response.json()

    expect(response.status).toBe(200)
    expect(data.files).toHaveLength(2)
    expect(data.files[0].name).toBe('file001.xml')
    expect(data.files[1].name).toBe('file002.xml')
    expect(data.totalCount).toBe(2)
    expect(data.incomplete).toBe(false)
    expect(data.query).toBe('001')
  })

  it('filters by file extension', async () => {
    mockGetServerSession.mockResolvedValueOnce({
      accessToken: 'test-token',
      user: { email: 'test@example.com' },
    } as any)

    const allFiles = [
      { path: 'file.xml', name: 'file.xml', type: 'file' },
      { path: 'file.txt', name: 'file.txt', type: 'file' },
      { path: 'file.json', name: 'file.json', type: 'file' },
    ]

    mockGetFiles.mockResolvedValueOnce(allFiles)

    const request = new NextRequest('http://localhost:3000/api/github/search?owner=test&repo=repo&q=file&extension=json')
    const response = await GET(request)
    const data = await response.json()

    expect(response.status).toBe(200)
    expect(data.files).toHaveLength(1)
    expect(data.files[0].name).toBe('file.json')
  })

  it('searches in file paths as well as names', async () => {
    mockGetServerSession.mockResolvedValueOnce({
      accessToken: 'test-token',
      user: { email: 'test@example.com' },
    } as any)

    const allFiles = [
      { path: 'folder/subfolder/file.xml', name: 'file.xml', type: 'file' },
      { path: 'other/file.xml', name: 'file.xml', type: 'file' },
      { path: 'test.xml', name: 'test.xml', type: 'file' },
    ]

    mockGetFiles.mockResolvedValueOnce(allFiles)

    const request = new NextRequest('http://localhost:3000/api/github/search?owner=test&repo=repo&q=subfolder&extension=xml')
    const response = await GET(request)
    const data = await response.json()

    expect(response.status).toBe(200)
    expect(data.files).toHaveLength(1)
    expect(data.files[0].path).toBe('folder/subfolder/file.xml')
  })

  it('limits results to 100 files', async () => {
    mockGetServerSession.mockResolvedValueOnce({
      accessToken: 'test-token',
      user: { email: 'test@example.com' },
    } as any)

    const manyFiles = Array.from({ length: 150 }, (_, i) => ({
      path: `file${i}.xml`,
      name: `file${i}.xml`,
      type: 'file' as const,
    }))

    mockGetFiles.mockResolvedValueOnce(manyFiles)

    const request = new NextRequest('http://localhost:3000/api/github/search?owner=test&repo=repo&q=file&extension=xml')
    const response = await GET(request)
    const data = await response.json()

    expect(response.status).toBe(200)
    expect(data.files).toHaveLength(100)
    expect(data.totalCount).toBe(150)
  })

  it('handles rate limiting gracefully', async () => {
    mockGetServerSession.mockResolvedValueOnce({
      accessToken: 'test-token',
      user: { email: 'test@example.com' },
    } as any)

    const rateLimitError = new Error('API rate limit exceeded') as Error & { status: number }
    rateLimitError.status = 403
    mockGetFiles.mockRejectedValueOnce(rateLimitError)

    const request = new NextRequest('http://localhost:3000/api/github/search?owner=test&repo=repo&q=test&extension=xml')
    const response = await GET(request)
    const data = await response.json()

    expect(response.status).toBe(429)
    expect(data.error).toBe('Search API rate limit exceeded')
    expect(data.details).toBe('Please wait a moment before searching again')
  })

  it('handles general errors', async () => {
    mockGetServerSession.mockResolvedValueOnce({
      accessToken: 'test-token',
      user: { email: 'test@example.com' },
    } as any)

    mockGetFiles.mockRejectedValueOnce(new Error('Network error'))

    const request = new NextRequest('http://localhost:3000/api/github/search?owner=test&repo=repo&q=test&extension=xml')
    const response = await GET(request)
    const data = await response.json()

    expect(response.status).toBe(500)
    expect(data.error).toBe('Failed to search files')
    expect(data.details).toBe('Network error')
  })

  it('performs case-insensitive search', async () => {
    mockGetServerSession.mockResolvedValueOnce({
      accessToken: 'test-token',
      user: { email: 'test@example.com' },
    } as any)

    const allFiles = [
      { path: 'TEST.xml', name: 'TEST.xml', type: 'file' },
      { path: 'Test.xml', name: 'Test.xml', type: 'file' },
      { path: 'test.xml', name: 'test.xml', type: 'file' },
      { path: 'other.xml', name: 'other.xml', type: 'file' },
    ]

    mockGetFiles.mockResolvedValueOnce(allFiles)

    const request = new NextRequest('http://localhost:3000/api/github/search?owner=test&repo=repo&q=TEST&extension=xml')
    const response = await GET(request)
    const data = await response.json()

    expect(response.status).toBe(200)
    expect(data.files).toHaveLength(3)
    expect(data.files.map((f: any) => f.name)).toEqual(['TEST.xml', 'Test.xml', 'test.xml'])
  })
})