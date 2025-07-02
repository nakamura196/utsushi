import { StorageProvider, StorageFile, StorageFolder } from '@tei-iiif-editor/shared-types'

// Storage Manager to handle multiple providers
export class StorageManager {
  private providers: Map<string, StorageProvider> = new Map()
  private currentProvider: string | null = null

  registerProvider(name: string, provider: StorageProvider) {
    this.providers.set(name, provider)
  }

  setCurrentProvider(name: string) {
    if (!this.providers.has(name)) {
      throw new Error(`Provider ${name} not found`)
    }
    this.currentProvider = name
  }

  getCurrentProvider(): StorageProvider {
    if (!this.currentProvider) {
      throw new Error('No storage provider selected')
    }
    const provider = this.providers.get(this.currentProvider)
    if (!provider) {
      throw new Error('Current provider not found')
    }
    return provider
  }

  getProvider(name: string): StorageProvider | undefined {
    return this.providers.get(name)
  }

  listProviders(): string[] {
    return Array.from(this.providers.keys())
  }
}

// Base class for storage providers
export abstract class BaseStorageProvider implements StorageProvider {
  abstract isAuthenticated(): Promise<boolean>
  abstract authenticate(): Promise<void>
  abstract logout(): Promise<void>
  abstract listFiles(path?: string): Promise<(StorageFile | StorageFolder)[]>
  abstract getFile(path: string): Promise<StorageFile>
  abstract saveFile(path: string, content: string): Promise<StorageFile>
  abstract deleteFile(path: string): Promise<void>
}

// Utility functions
export function isFile(item: StorageFile | StorageFolder): item is StorageFile {
  // A file is determined by the absence of children property and presence of size/content
  return !('children' in item) && ('size' in item || 'content' in item)
}

export function isFolder(item: StorageFile | StorageFolder): item is StorageFolder {
  // A folder is determined by the presence of children property
  return 'children' in item
}