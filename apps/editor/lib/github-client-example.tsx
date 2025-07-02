/**
 * Example client code for handling GitHub repositories with large directories
 * 
 * This demonstrates how to use the enhanced files API that automatically
 * handles directories with more than 1000 files
 */

interface GitHubFile {
  name: string
  path: string
  type: 'file' | 'directory'
  size?: number
  sha: string
}

interface PaginationInfo {
  page: number
  perPage: number
  totalFiles: number
  totalPages: number
  hasNext: boolean
  hasPrev: boolean
}

interface DirectoryResponse {
  type: 'directory'
  files: GitHubFile[]
  method: 'contents-api' | 'tree-api' | 'tree-api-fallback'
  pagination: PaginationInfo
  notice?: string
}

interface FileResponse {
  type: 'file'
  content: unknown
  method: string
}

interface FileContentResponse {
  content: string
  sha: string
  size?: number
  name?: string
  path?: string
  method: string
  notice?: string
}

class GitHubClient {
  /**
   * Fetch files from a GitHub directory
   * Automatically handles large directories by switching to tree API
   */
  static async fetchFiles(
    owner: string,
    repo: string,
    path: string = '',
    page: number = 1,
    perPage: number = 100,
    forceTreeApi: boolean = false
  ): Promise<DirectoryResponse | FileResponse> {
    const params = new URLSearchParams({
      owner,
      repo,
      path,
      page: page.toString(),
      perPage: perPage.toString()
    })
    
    if (forceTreeApi) {
      params.append('forceTreeApi', 'true')
    }

    const response = await fetch(`/api/github/files-v2?${params}`)
    
    if (!response.ok) {
      const error = await response.json()
      throw new Error(error.error || 'Failed to fetch files')
    }

    return response.json()
  }

  /**
   * Fetch file content, supporting large files
   */
  static async fetchFileContent(
    owner: string,
    repo: string,
    path?: string,
    sha?: string
  ): Promise<FileContentResponse> {
    const response = await fetch('/api/github/files-v2', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ owner, repo, path, sha })
    })

    if (!response.ok) {
      const error = await response.json()
      throw new Error(error.error || 'Failed to fetch file content')
    }

    return response.json()
  }

  /**
   * Load all files from a large directory with pagination
   */
  static async *loadAllFiles(
    owner: string,
    repo: string,
    path: string = '',
    perPage: number = 100
  ): AsyncGenerator<GitHubFile[], void, unknown> {
    let page = 1
    let hasMore = true

    while (hasMore) {
      const response = await this.fetchFiles(owner, repo, path, page, perPage)
      
      if (response.type !== 'directory') {
        throw new Error('Path is not a directory')
      }

      yield response.files

      hasMore = response.pagination.hasNext
      page++
    }
  }

  /**
   * Load all files at once (use with caution for very large directories)
   */
  static async loadAllFilesAtOnce(
    owner: string,
    repo: string,
    path: string = ''
  ): Promise<{ files: GitHubFile[], method: string }> {
    const allFiles: GitHubFile[] = []
    let method = ''

    for await (const files of this.loadAllFiles(owner, repo, path)) {
      allFiles.push(...files)
      if (!method) {
        const response = await this.fetchFiles(owner, repo, path, 1, 100)
        if (response.type === 'directory') {
          method = response.method
        }
      }
    }

    return { files: allFiles, method }
  }
}

// Example React hook for using the GitHub client
export function useGitHubFiles(owner: string, repo: string, path: string) {
  const [files, setFiles] = useState<GitHubFile[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [pagination, setPagination] = useState<PaginationInfo | null>(null)
  const [apiMethod, setApiMethod] = useState<string>('')

  const loadFiles = useCallback(async (page: number = 1) => {
    setLoading(true)
    setError(null)

    try {
      const response = await GitHubClient.fetchFiles(owner, repo, path, page)
      
      if (response.type === 'directory') {
        setFiles(response.files)
        setPagination(response.pagination)
        setApiMethod(response.method)
        
        // Log if we had to fall back to tree API
        if (response.notice) {
          console.log(response.notice)
        }
      } else {
        setError('Path is not a directory')
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load files')
    } finally {
      setLoading(false)
    }
  }, [owner, repo, path])

  return {
    files,
    loading,
    error,
    pagination,
    apiMethod,
    loadFiles,
    isUsingTreeApi: apiMethod.includes('tree-api')
  }
}

// Example usage in a component
export function FileExplorer({ owner, repo, path }: { owner: string; repo: string; path: string }) {
  const { files, loading, error, pagination, apiMethod, loadFiles, isUsingTreeApi } = useGitHubFiles(owner, repo, path)

  useEffect(() => {
    loadFiles(1)
  }, [loadFiles])

  if (loading) return <div>Loading files...</div>;
  if (error) return <div>Error: {error}</div>;

  return (
    <div>
      <div className="mb-4">
        <p>Total files: {pagination?.totalFiles || 0}</p>
        <p>API method: {apiMethod}</p>
        {isUsingTreeApi && (
          <p className="text-yellow-600">
            Using Tree API due to large number of files
          </p>
        )}
      </div>

      <ul>
        {files.map(file => (
          <li key={file.path}>
            {file.type === 'directory' ? '📁' : '📄'} {file.name}
            {file.size && ` (${file.size} bytes)`}
          </li>
        ))}
      </ul>

      {pagination && pagination.totalPages > 1 && (
        <div className="mt-4 flex gap-2">
          <button
            onClick={() => loadFiles(pagination.page - 1)}
            disabled={!pagination.hasPrev}
          >
            Previous
          </button>
          <span>
            Page {pagination.page} of {pagination.totalPages}
          </span>
          <button
            onClick={() => loadFiles(pagination.page + 1)}
            disabled={!pagination.hasNext}
          >
            Next
          </button>
        </div>
      )}
    </div>
  )
}

// Example: Loading a large file
export async function loadLargeFile(owner: string, repo: string, path: string) {
  try {
    // First try with path
    const content = await GitHubClient.fetchFileContent(owner, repo, path)
    console.log(`Loaded file using ${content.method}`)
    return content.content
  } catch (error) {
    console.error('Failed to load file:', error)
    
    // If it fails due to size, you might need to get the SHA first
    // This would require fetching the directory listing to get the file's SHA
    const dirPath = path.split('/').slice(0, -1).join('/')
    const fileName = path.split('/').pop()
    
    const response = await GitHubClient.fetchFiles(owner, repo, dirPath)
    if (response.type === 'directory') {
      const file = response.files.find(f => f.name === fileName)
      if (file) {
        const content = await GitHubClient.fetchFileContent(owner, repo, undefined, file.sha)
        console.log(`Loaded file using ${content.method} with SHA`)
        return content.content
      }
    }
    
    throw error
  }
}

// Add this import at the top of the file
import { useState, useEffect, useCallback } from 'react'