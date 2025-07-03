import '@testing-library/jest-dom'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { GitHubFileList } from '@/components/github/GitHubFileList'
import { GitHubRepo } from '@/components/github/GitHubRepoList'
import { useSearchParams, useRouter, usePathname } from 'next/navigation'

// Mock next/navigation
jest.mock('next/navigation', () => ({
  useSearchParams: jest.fn(),
  useRouter: jest.fn(),
  usePathname: jest.fn(),
}))

// Mock next-intl
jest.mock('next-intl', () => ({
  useTranslations: () => (key: string) => key,
}), { virtual: true })

// Mock fetch
global.fetch = jest.fn()

describe('GitHubFileList', () => {
  const mockRepo: GitHubRepo = {
    id: 1,
    name: 'test-repo',
    fullName: 'test-owner/test-repo',
    owner: 'test-owner',
    defaultBranch: 'main',
    description: 'Test repository',
    private: false,
    updatedAt: '2024-01-01T00:00:00Z',
  }

  const mockFiles = [
    { name: 'file1.xml', path: 'file1.xml', type: 'file' as const, size: 1024 },
    { name: 'file2.xml', path: 'file2.xml', type: 'file' as const, size: 2048 },
    { name: 'folder', path: 'folder', type: 'dir' as const },
  ]

  const mockOnFileSelect = jest.fn()
  const mockPush = jest.fn()
  const mockReplace = jest.fn()

  beforeEach(() => {
    jest.clearAllMocks()
    ;(useSearchParams as jest.Mock).mockReturnValue({
      get: jest.fn().mockReturnValue(null),
    })
    ;(useRouter as jest.Mock).mockReturnValue({
      push: mockPush,
      replace: mockReplace,
    })
    ;(usePathname as jest.Mock).mockReturnValue('/test-path')
    ;(global.fetch as jest.Mock).mockResolvedValue({
      ok: true,
      json: async () => ({ files: mockFiles }),
    })
  })

  describe('Directory browsing', () => {
    it('renders file list correctly', async () => {
      render(
        <GitHubFileList
          repo={mockRepo}
          onFileSelect={mockOnFileSelect}
        />
      )

      await waitFor(() => {
        expect(screen.getByText('file1.xml')).toBeInTheDocument()
        expect(screen.getByText('file2.xml')).toBeInTheDocument()
        expect(screen.getByText('folder')).toBeInTheDocument()
      })
    })

    it('handles file selection', async () => {
      render(
        <GitHubFileList
          repo={mockRepo}
          onFileSelect={mockOnFileSelect}
        />
      )

      await waitFor(() => {
        const file1 = screen.getByText('file1.xml')
        fireEvent.click(file1.closest('button')!)
      })

      expect(mockOnFileSelect).toHaveBeenCalledWith(mockFiles[0])
    })

    it('handles directory navigation', async () => {
      render(
        <GitHubFileList
          repo={mockRepo}
          onFileSelect={mockOnFileSelect}
        />
      )

      await waitFor(() => {
        const folderButton = screen.getByText('folder').closest('button')
        fireEvent.click(folderButton!)
      })

      await waitFor(() => {
        expect(global.fetch).toHaveBeenCalledWith(
          expect.stringContaining('path=folder')
        )
      })
    })

    it('shows truncation warning for large directories', async () => {
      ;(global.fetch as jest.Mock).mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          files: mockFiles,
          totalFiles: 2000,
          truncated: true,
        }),
      })

      render(
        <GitHubFileList
          repo={mockRepo}
          onFileSelect={mockOnFileSelect}
        />
      )

      await waitFor(() => {
        expect(screen.getByText(/Showing first 1,000 of 2,000 files/)).toBeInTheDocument()
      })
    })
  })

  describe('Search functionality', () => {
    it('switches to search mode when search button is clicked', async () => {
      render(
        <GitHubFileList
          repo={mockRepo}
          onFileSelect={mockOnFileSelect}
        />
      )

      await waitFor(() => {
        const searchButton = screen.getByText('searchFiles')
        fireEvent.click(searchButton)
      })

      expect(screen.getByPlaceholderText('searchPlaceholder')).toBeInTheDocument()
    })

    it('performs search on Enter key', async () => {
      const searchResults = [
        { name: 'result1.xml', path: 'path/to/result1.xml', type: 'file' as const },
        { name: 'result2.xml', path: 'other/result2.xml', type: 'file' as const },
      ]

      ;(global.fetch as jest.Mock).mockImplementation((url) => {
        if (url.includes('/api/github/search')) {
          return Promise.resolve({
            ok: true,
            json: async () => ({ files: searchResults }),
          })
        }
        return Promise.resolve({
          ok: true,
          json: async () => ({ files: mockFiles }),
        })
      })

      render(
        <GitHubFileList
          repo={mockRepo}
          onFileSelect={mockOnFileSelect}
        />
      )

      // Switch to search mode
      await waitFor(() => {
        const searchButton = screen.getByText('searchFiles')
        fireEvent.click(searchButton)
      })

      // Type search query
      const searchInput = screen.getByPlaceholderText('searchPlaceholder')
      fireEvent.change(searchInput, { target: { value: 'test query' } })
      fireEvent.keyDown(searchInput, { key: 'Enter' })

      await waitFor(() => {
        expect(global.fetch).toHaveBeenCalledWith(
          expect.stringContaining('/api/github/search?owner=test-owner&repo=test-repo&q=test%20query&extension=xml')
        )
      })

      // Verify URL is updated
      expect(mockReplace).toHaveBeenCalledWith(
        expect.stringContaining('search=test%20query')
      )
    })

    it('loads search from URL parameter', async () => {
      const mockSearchParams = new URLSearchParams()
      mockSearchParams.set('search', 'initial search')
      
      ;(useSearchParams as jest.Mock).mockReturnValue({
        get: (key: string) => key === 'search' ? 'initial search' : null,
      })

      ;(global.fetch as jest.Mock).mockImplementation((url) => {
        if (url.includes('/api/github/search')) {
          return Promise.resolve({
            ok: true,
            json: async () => ({ files: [] }),
          })
        }
        return Promise.resolve({
          ok: true,
          json: async () => ({ files: mockFiles }),
        })
      })

      render(
        <GitHubFileList
          repo={mockRepo}
          onFileSelect={mockOnFileSelect}
        />
      )

      await waitFor(() => {
        expect(screen.getByDisplayValue('initial search')).toBeInTheDocument()
        expect(global.fetch).toHaveBeenCalledWith(
          expect.stringContaining('q=initial%20search')
        )
      })
    })

    it('exits search mode when X button is clicked', async () => {
      render(
        <GitHubFileList
          repo={mockRepo}
          onFileSelect={mockOnFileSelect}
        />
      )

      // Switch to search mode
      await waitFor(() => {
        const searchButton = screen.getByText('searchFiles')
        fireEvent.click(searchButton)
      })

      // Click exit button
      const exitButton = screen.getByRole('button', { name: '' })
      fireEvent.click(exitButton)

      await waitFor(() => {
        expect(screen.queryByPlaceholderText('searchPlaceholder')).not.toBeInTheDocument()
        expect(mockReplace).toHaveBeenCalledWith('/test-path?')
      })
    })
  })

  describe('Error handling', () => {
    it('displays error message when fetch fails', async () => {
      ;(global.fetch as jest.Mock).mockRejectedValueOnce(new Error('Network error'))

      render(
        <GitHubFileList
          repo={mockRepo}
          onFileSelect={mockOnFileSelect}
        />
      )

      await waitFor(() => {
        expect(screen.getByText('Network error')).toBeInTheDocument()
      })
    })

    it('displays no files message when directory is empty', async () => {
      ;(global.fetch as jest.Mock).mockResolvedValueOnce({
        ok: true,
        json: async () => ({ files: [] }),
      })

      render(
        <GitHubFileList
          repo={mockRepo}
          onFileSelect={mockOnFileSelect}
        />
      )

      await waitFor(() => {
        expect(screen.getByText('noFilesFound')).toBeInTheDocument()
      })
    })
  })

  describe('File filtering', () => {
    it('applies custom file filter', async () => {
      const customFilter = (file: any) => file.name.endsWith('.txt')
      const mixedFiles = [
        { name: 'file1.xml', path: 'file1.xml', type: 'file' as const },
        { name: 'file2.txt', path: 'file2.txt', type: 'file' as const },
        { name: 'folder', path: 'folder', type: 'dir' as const },
      ]

      ;(global.fetch as jest.Mock).mockResolvedValueOnce({
        ok: true,
        json: async () => ({ files: mixedFiles }),
      })

      render(
        <GitHubFileList
          repo={mockRepo}
          onFileSelect={mockOnFileSelect}
          fileFilter={customFilter}
        />
      )

      await waitFor(() => {
        expect(screen.queryByText('file1.xml')).not.toBeInTheDocument()
        expect(screen.getByText('file2.txt')).toBeInTheDocument()
        expect(screen.getByText('folder')).toBeInTheDocument() // Directories always shown
      })
    })
  })
})