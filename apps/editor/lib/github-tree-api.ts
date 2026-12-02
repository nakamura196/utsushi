import { Octokit } from '@octokit/rest'
import { base64ToUtf8 } from './base64'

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

/** Map a raw tree entry to FileInfo. Entries listed from a subtree carry a
 *  basename rather than a full path, so `parentPath` restores it. */
function toFileInfo(item: TreeItem, parentPath: string = ''): FileInfo {
  const entryPath = item.path || ''
  return {
    name: entryPath.split('/').pop() || '',
    path: parentPath ? `${parentPath}/${entryPath}` : entryPath,
    type: item.type === 'blob' ? 'file' : 'directory',
    size: item.size,
    sha: item.sha || ''
  }
}

/**
 * GitHub Tree API client for handling large directories
 * 
 * The tree API supports up to 100,000 entries (vs 1,000 for contents API)
 * and can handle recursive directory fetching up to 7MB of data
 */
export class GitHubTreeAPI {
  private octokit: Octokit

  /** An Octokit (the browser's, pointed at the API Worker) or a token (Next routes). */
  constructor(auth: Octokit | string) {
    this.octokit = typeof auth === 'string' ? new Octokit({ auth }) : auth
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
    recursive: boolean = false,
    ref?: string
  ): Promise<FileInfo[]> {
    try {
      const rootTreeSha = await this.getRootTreeSha(owner, repo, ref)
      const dirPath = path.replace(/^\/+|\/+$/g, '')

      if (recursive) {
        const { data: treeData } = await this.octokit.git.getTree({
          owner,
          repo,
          tree_sha: rootTreeSha,
          recursive: '1'
        }) as { data: TreeResponse }

        if (treeData.truncated) {
          console.warn('Tree response was truncated. Consider fetching subdirectories individually.')
        }

        // Paths in a recursive tree are already full repository paths.
        const prefix = dirPath ? `${dirPath}/` : ''
        return treeData.tree
          .filter(item => (item.path || '').startsWith(prefix))
          .map(item => toFileInfo(item))
      }

      // Non-recursive: resolve the directory's own tree and list its direct
      // children. Listing the root tree and filtering by prefix cannot work —
      // a non-recursive root tree only holds the repository's top-level entries.
      const treeSha = dirPath
        ? await this.resolveTreeSha(owner, repo, rootTreeSha, dirPath)
        : rootTreeSha

      const { data: treeData } = await this.octokit.git.getTree({
        owner,
        repo,
        tree_sha: treeSha
      }) as { data: TreeResponse }

      if (treeData.truncated) {
        console.warn(`Tree response for "${dirPath || '/'}" was truncated.`)
      }

      // Entries inside a subtree carry basenames, not full paths.
      return treeData.tree.map(item => toFileInfo(item, dirPath))
    } catch (error) {
      console.error('Error fetching files with tree API:', error)
      throw error
    }
  }

  /** SHA of the tree at the tip of the given branch (or the repository's default branch). */
  private async getRootTreeSha(owner: string, repo: string, ref?: string): Promise<string> {
    const branch = ref || (await this.octokit.repos.get({ owner, repo })).data.default_branch

    const { data: refData } = await this.octokit.git.getRef({
      owner,
      repo,
      ref: `heads/${branch}`
    })

    const { data: commitData } = await this.octokit.git.getCommit({
      owner,
      repo,
      commit_sha: refData.object.sha
    })

    return commitData.tree.sha
  }

  /** Walk `path` one segment at a time to find that directory's tree SHA. */
  private async resolveTreeSha(
    owner: string,
    repo: string,
    rootTreeSha: string,
    path: string
  ): Promise<string> {
    let treeSha = rootTreeSha

    for (const segment of path.split('/').filter(Boolean)) {
      const { data } = await this.octokit.git.getTree({
        owner,
        repo,
        tree_sha: treeSha
      }) as { data: TreeResponse }

      const entry = data.tree.find(item => item.path === segment && item.type === 'tree')
      if (!entry?.sha) {
        throw new Error(`Directory not found in tree: ${path}`)
      }
      treeSha = entry.sha
    }

    return treeSha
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
    treeSha: string,
    parentPath: string = ''
  ): Promise<FileInfo[]> {
    try {
      const { data: treeData } = await this.octokit.git.getTree({
        owner,
        repo,
        tree_sha: treeSha
      }) as { data: TreeResponse }

      return treeData.tree.map(item => toFileInfo(item, parentPath))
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
      return base64ToUtf8(data.content)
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
    path: string = '',
    ref?: string
  ): Promise<{ files: FileInfo[], usedTreeApi: boolean }> {
    try {
      // Try contents API first (simpler and includes more metadata)
      const { data } = await this.octokit.repos.getContent({
        owner,
        repo,
        path,
        ...(ref ? { ref } : {})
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
        const files = await this.getFiles(owner, repo, path, false, ref)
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