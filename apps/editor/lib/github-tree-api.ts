import { Octokit } from '@octokit/rest'

interface TreeItem {
  path?: string
  mode?: string
  type?: string
  sha?: string
  size?: number
  url?: string
}

interface TreeResponse {
  sha: string
  url: string
  tree: TreeItem[]
  truncated: boolean
}

interface FileInfo {
  name: string
  path: string
  type: 'file' | 'directory'
  size?: number
  sha: string
}

/**
 * GitHub Tree API client for handling large directories
 * 
 * The tree API supports up to 100,000 entries (vs 1,000 for contents API)
 * and can handle recursive directory fetching up to 7MB of data
 */
export class GitHubTreeAPI {
  private octokit: Octokit

  constructor(accessToken: string) {
    this.octokit = new Octokit({ auth: accessToken })
  }

  /**
   * Get files from a directory using the tree API
   * This method handles directories with more than 1,000 files
   * 
   * @param owner Repository owner
   * @param repo Repository name
   * @param path Directory path (optional, defaults to root)
   * @param recursive Whether to fetch recursively (default: false)
   * @returns Array of file information
   */
  async getFiles(
    owner: string,
    repo: string,
    path: string = '',
    recursive: boolean = false
  ): Promise<FileInfo[]> {
    try {
      // First, get the default branch
      const { data: repoData } = await this.octokit.repos.get({
        owner,
        repo
      })
      
      const defaultBranch = repoData.default_branch

      // Get the latest commit SHA for the branch
      const { data: refData } = await this.octokit.git.getRef({
        owner,
        repo,
        ref: `heads/${defaultBranch}`
      })
      
      const commitSha = refData.object.sha

      // Get the commit to find the tree SHA
      const { data: commitData } = await this.octokit.git.getCommit({
        owner,
        repo,
        commit_sha: commitSha
      })
      
      const treeSha = commitData.tree.sha

      // Get the tree
      const { data: treeData } = await this.octokit.git.getTree({
        owner,
        repo,
        tree_sha: treeSha,
        recursive: recursive ? '1' : undefined
      }) as { data: TreeResponse }

      if (treeData.truncated) {
        console.warn('Tree response was truncated. Consider fetching subdirectories individually.')
      }

      // Filter and map the tree items
      let files = treeData.tree.map(item => ({
        name: item.path?.split('/').pop() || '',
        path: item.path || '',
        type: item.type === 'blob' ? 'file' : 'directory',
        size: item.size,
        sha: item.sha || ''
      } as FileInfo))

      // If a specific path is requested, filter to that directory
      if (path) {
        const normalizedPath = path.endsWith('/') ? path.slice(0, -1) : path
        files = files.filter(file => {
          if (file.path === normalizedPath) return false // Skip the directory itself
          
          const filePath = file.path
          const isInDirectory = filePath.startsWith(normalizedPath + '/')
          
          if (!isInDirectory) return false
          
          // For non-recursive, only include direct children
          if (!recursive) {
            const relativePath = filePath.slice(normalizedPath.length + 1)
            const isDirectChild = !relativePath.includes('/')
            return isDirectChild
          }
          
          return true
        })
      }

      return files
    } catch (error) {
      console.error('Error fetching files with tree API:', error)
      throw error
    }
  }

  /**
   * Get files from a specific subdirectory when tree is truncated
   * This is useful when the main tree response is truncated
   * 
   * @param owner Repository owner
   * @param repo Repository name
   * @param treeSha The SHA of the subtree to fetch
   * @returns Array of file information
   */
  async getSubtree(
    owner: string,
    repo: string,
    treeSha: string
  ): Promise<FileInfo[]> {
    try {
      const { data: treeData } = await this.octokit.git.getTree({
        owner,
        repo,
        tree_sha: treeSha
      }) as { data: TreeResponse }

      return treeData.tree.map(item => ({
        name: item.path?.split('/').pop() || '',
        path: item.path || '',
        type: item.type === 'blob' ? 'file' : 'directory',
        size: item.size,
        sha: item.sha || ''
      }))
    } catch (error) {
      console.error('Error fetching subtree:', error)
      throw error
    }
  }

  /**
   * Get file content using the blob API
   * This is necessary for files over 1MB that can't be fetched with contents API
   * 
   * @param owner Repository owner
   * @param repo Repository name
   * @param fileSha The SHA of the file blob
   * @returns The file content as a string
   */
  async getFileContent(
    owner: string,
    repo: string,
    fileSha: string
  ): Promise<string> {
    try {
      const { data } = await this.octokit.git.getBlob({
        owner,
        repo,
        file_sha: fileSha
      })

      // The content is base64 encoded
      return Buffer.from(data.content, 'base64').toString('utf-8')
    } catch (error) {
      console.error('Error fetching file content:', error)
      throw error
    }
  }

  /**
   * Check if we should use tree API based on directory size
   * This method first tries the contents API and falls back to tree API if needed
   * 
   * @param owner Repository owner
   * @param repo Repository name
   * @param path Directory path
   * @returns Files array and whether tree API was used
   */
  async getFilesWithFallback(
    owner: string,
    repo: string,
    path: string = ''
  ): Promise<{ files: FileInfo[], usedTreeApi: boolean }> {
    try {
      // Try contents API first (simpler and includes more metadata)
      const { data } = await this.octokit.repos.getContent({
        owner,
        repo,
        path
      })

      if (Array.isArray(data)) {
        const files = data.map(item => ({
          name: item.name,
          path: item.path,
          type: item.type as 'file' | 'directory',
          size: item.size,
          sha: item.sha
        }))
        
        return { files, usedTreeApi: false }
      }
      
      // Single file response
      throw new Error('Path is a file, not a directory')
    } catch (error) {
      // If we get a 403 with "too many files" message, use tree API
      const err = error as Error & { status?: number; message?: string }
      if (err.status === 403 || err.message?.includes('too many files')) {
        console.log('Directory has too many files, switching to tree API')
        const files = await this.getFiles(owner, repo, path, false)
        return { files, usedTreeApi: true }
      }
      
      throw error
    }
  }
}

// Example usage in an API route
export async function handleLargeDirectory(
  accessToken: string,
  owner: string,
  repo: string,
  path: string
) {
  const treeAPI = new GitHubTreeAPI(accessToken)
  
  // Method 1: Try contents API first, fallback to tree API
  const { files, usedTreeApi } = await treeAPI.getFilesWithFallback(owner, repo, path)
  
  // Method 2: Directly use tree API for known large directories
  // const files = await treeAPI.getFiles(owner, repo, path, false)
  
  // Method 3: Get recursive tree (careful with large repos)
  // const allFiles = await treeAPI.getFiles(owner, repo, path, true)
  
  return {
    files,
    method: usedTreeApi ? 'tree-api' : 'contents-api',
    totalFiles: files.length
  }
}