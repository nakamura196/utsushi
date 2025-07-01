import { Octokit } from '@octokit/rest'
import { BaseStorageProvider } from '@tei-iiif-editor/storage-core'
import { StorageFile, StorageFolder } from '@tei-iiif-editor/shared-types'

export interface GitHubStorageConfig {
  owner: string
  repo: string
  branch?: string
  basePath?: string
  clientId?: string
  clientSecret?: string
}

export class GitHubStorageProvider extends BaseStorageProvider {
  private octokit: Octokit | null = null
  private config: GitHubStorageConfig
  private token: string | null = null

  constructor(config: GitHubStorageConfig) {
    super()
    this.config = {
      branch: 'main',
      basePath: '',
      ...config
    }
  }

  async isAuthenticated(): Promise<boolean> {
    return this.token !== null && this.octokit !== null
  }

  async authenticate(): Promise<void> {
    // In a real implementation, this would handle OAuth flow
    // For now, we'll use a personal access token from environment
    const token = process.env.GITHUB_TOKEN || await this.performOAuthFlow()
    
    this.token = token
    this.octokit = new Octokit({
      auth: token
    })
  }

  private async performOAuthFlow(): Promise<string> {
    // This would typically redirect to GitHub OAuth
    // For now, throw an error indicating manual setup needed
    throw new Error('GitHub OAuth not implemented. Please set GITHUB_TOKEN environment variable.')
  }

  async logout(): Promise<void> {
    this.token = null
    this.octokit = null
  }

  async listFiles(path: string = ''): Promise<(StorageFile | StorageFolder)[]> {
    if (!this.octokit) throw new Error('Not authenticated')

    const fullPath = this.config.basePath ? `${this.config.basePath}/${path}` : path

    try {
      const { data } = await this.octokit.repos.getContent({
        owner: this.config.owner,
        repo: this.config.repo,
        path: fullPath,
        ref: this.config.branch
      })

      if (!Array.isArray(data)) {
        // Single file
        return [this.mapToStorageFile(data as any)]
      }

      return data.map(item => {
        if (item.type === 'file') {
          return this.mapToStorageFile(item)
        } else {
          return this.mapToStorageFolder(item)
        }
      })
    } catch (error) {
      console.error('Error listing files:', error)
      return []
    }
  }

  async getFile(path: string): Promise<StorageFile> {
    if (!this.octokit) throw new Error('Not authenticated')

    const fullPath = this.config.basePath ? `${this.config.basePath}/${path}` : path

    const { data } = await this.octokit.repos.getContent({
      owner: this.config.owner,
      repo: this.config.repo,
      path: fullPath,
      ref: this.config.branch
    })

    if (Array.isArray(data) || data.type !== 'file') {
      throw new Error('Path is not a file')
    }

    // Decode base64 content
    const content = Buffer.from(data.content || '', 'base64').toString('utf-8')

    return {
      id: data.sha,
      name: data.name,
      path: data.path,
      size: data.size,
      content
    }
  }

  async saveFile(path: string, content: string): Promise<StorageFile> {
    if (!this.octokit) throw new Error('Not authenticated')

    const fullPath = this.config.basePath ? `${this.config.basePath}/${path}` : path

    // Get current file SHA if it exists
    let sha: string | undefined
    try {
      const { data } = await this.octokit.repos.getContent({
        owner: this.config.owner,
        repo: this.config.repo,
        path: fullPath,
        ref: this.config.branch
      })
      
      if (!Array.isArray(data) && data.type === 'file') {
        sha = data.sha
      }
    } catch (error) {
      // File doesn't exist, which is fine
    }

    // Create or update file
    const { data } = await this.octokit.repos.createOrUpdateFileContents({
      owner: this.config.owner,
      repo: this.config.repo,
      path: fullPath,
      message: `Update ${path}`,
      content: Buffer.from(content).toString('base64'),
      branch: this.config.branch,
      sha
    })

    return {
      id: data.content?.sha || '',
      name: data.content?.name || path.split('/').pop() || '',
      path: data.content?.path || fullPath,
      size: data.content?.size,
      content
    }
  }

  async deleteFile(path: string): Promise<void> {
    if (!this.octokit) throw new Error('Not authenticated')

    const fullPath = this.config.basePath ? `${this.config.basePath}/${path}` : path

    // Get file SHA
    const { data } = await this.octokit.repos.getContent({
      owner: this.config.owner,
      repo: this.config.repo,
      path: fullPath,
      ref: this.config.branch
    })

    if (Array.isArray(data) || data.type !== 'file') {
      throw new Error('Path is not a file')
    }

    await this.octokit.repos.deleteFile({
      owner: this.config.owner,
      repo: this.config.repo,
      path: fullPath,
      message: `Delete ${path}`,
      sha: data.sha,
      branch: this.config.branch
    })
  }

  private mapToStorageFile(item: any): StorageFile {
    return {
      id: item.sha,
      name: item.name,
      path: item.path,
      size: item.size
    }
  }

  private mapToStorageFolder(item: any): StorageFolder {
    return {
      id: item.sha,
      name: item.name,
      path: item.path
    }
  }
}