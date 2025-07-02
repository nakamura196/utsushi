# @tei-iiif-editor/storage-core

Core storage abstraction layer providing a unified interface for managing files across different storage providers. This package implements the foundation for pluggable storage backends in the TEI-IIIF Editor.

## 📦 Installation

```bash
pnpm add @tei-iiif-editor/storage-core
```

Or in a monorepo workspace:

```json
{
  "dependencies": {
    "@tei-iiif-editor/storage-core": "workspace:*"
  }
}
```

## 🏗 Architecture

The storage-core package provides:

- **StorageManager**: Central hub for managing multiple storage providers
- **BaseStorageProvider**: Abstract base class for implementing storage providers
- **Utility Functions**: Helper functions for working with storage types

## 🔧 Core Components

### StorageManager

The `StorageManager` class acts as a central registry and coordinator for different storage providers.

```typescript
import { StorageManager } from '@tei-iiif-editor/storage-core'
import { GitHubStorageProvider } from '@tei-iiif-editor/storage-github'

const manager = new StorageManager()

// Register storage providers
manager.registerProvider('github', new GitHubStorageProvider({
  owner: 'username',
  repo: 'repository'
}))

// Set active provider
manager.setCurrentProvider('github')

// Use the current provider
const provider = manager.getCurrentProvider()
const files = await provider.listFiles()
```

#### Methods

| Method | Description | Returns |
|--------|-------------|---------|
| `registerProvider(name, provider)` | Register a storage provider | `void` |
| `setCurrentProvider(name)` | Set the active provider | `void` |
| `getCurrentProvider()` | Get the current active provider | `StorageProvider` |
| `getProvider(name)` | Get a specific provider by name | `StorageProvider \| undefined` |
| `listProviders()` | List all registered provider names | `string[]` |

### BaseStorageProvider

Abstract base class that all storage providers should extend. Implements the `StorageProvider` interface from `@tei-iiif-editor/shared-types`.

```typescript
import { BaseStorageProvider } from '@tei-iiif-editor/storage-core'
import { StorageFile, StorageFolder } from '@tei-iiif-editor/shared-types'

class MyStorageProvider extends BaseStorageProvider {
  async isAuthenticated(): Promise<boolean> {
    // Implement authentication check
    return this.token !== null
  }

  async authenticate(): Promise<void> {
    // Implement authentication logic
    this.token = await this.performAuthentication()
  }

  async listFiles(path?: string): Promise<(StorageFile | StorageFolder)[]> {
    // Implement file listing
    return await this.fetchFiles(path)
  }

  // ... implement other required methods
}
```

#### Required Methods

All storage providers must implement these methods:

- `isAuthenticated(): Promise<boolean>`
- `authenticate(): Promise<void>`
- `logout(): Promise<void>`
- `listFiles(path?: string): Promise<(StorageFile | StorageFolder)[]>`
- `getFile(path: string): Promise<StorageFile>`
- `saveFile(path: string, content: string): Promise<StorageFile>`
- `deleteFile(path: string): Promise<void>`

#### Optional Methods

Providers can optionally implement:

- `createFolder?(path: string): Promise<StorageFolder>`
- `moveFile?(oldPath: string, newPath: string): Promise<StorageFile>`
- `copyFile?(sourcePath: string, targetPath: string): Promise<StorageFile>`

## 🛠 Utility Functions

### Type Guards

Helper functions to distinguish between files and folders:

```typescript
import { isFile, isFolder } from '@tei-iiif-editor/storage-core'
import { StorageFile, StorageFolder } from '@tei-iiif-editor/shared-types'

const items = await provider.listFiles()

items.forEach(item => {
  if (isFile(item)) {
    console.log(`File: ${item.name} (${item.size} bytes)`)
  } else if (isFolder(item)) {
    console.log(`Folder: ${item.name} (${item.children?.length || 0} items)`)
  }
})
```

## 📖 Usage Examples

### Basic Usage

```typescript
import { StorageManager } from '@tei-iiif-editor/storage-core'

// Create manager instance
const storage = new StorageManager()

// Register providers
storage.registerProvider('local', new LocalStorageProvider())
storage.registerProvider('github', new GitHubStorageProvider(config))

// Switch between providers
storage.setCurrentProvider('github')

// Use current provider
const currentProvider = storage.getCurrentProvider()
const authenticated = await currentProvider.isAuthenticated()

if (!authenticated) {
  await currentProvider.authenticate()
}

const files = await currentProvider.listFiles('documents/')
```

### Creating a Custom Storage Provider

```typescript
import { BaseStorageProvider } from '@tei-iiif-editor/storage-core'
import { StorageFile, StorageFolder } from '@tei-iiif-editor/shared-types'

class DropboxStorageProvider extends BaseStorageProvider {
  private accessToken: string | null = null

  async isAuthenticated(): Promise<boolean> {
    return this.accessToken !== null
  }

  async authenticate(): Promise<void> {
    // Implement Dropbox OAuth flow
    this.accessToken = await this.performDropboxAuth()
  }

  async logout(): Promise<void> {
    this.accessToken = null
  }

  async listFiles(path: string = ''): Promise<(StorageFile | StorageFolder)[]> {
    if (!this.accessToken) throw new Error('Not authenticated')
    
    // Implement Dropbox API call
    const response = await fetch('https://api.dropboxapi.com/2/files/list_folder', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${this.accessToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ path })
    })
    
    const data = await response.json()
    return this.convertDropboxEntries(data.entries)
  }

  async getFile(path: string): Promise<StorageFile> {
    // Implement file retrieval
    const response = await this.downloadFromDropbox(path)
    return {
      id: response.id,
      name: response.name,
      path: response.path_display,
      size: response.size,
      content: response.content
    }
  }

  // ... implement other methods
}
```

### Provider Registration and Management

```typescript
import { StorageManager } from '@tei-iiif-editor/storage-core'

class StorageService {
  private manager = new StorageManager()

  async initialize() {
    // Register multiple providers
    this.manager.registerProvider('github', new GitHubStorageProvider({
      owner: process.env.GITHUB_OWNER,
      repo: process.env.GITHUB_REPO
    }))

    this.manager.registerProvider('dropbox', new DropboxStorageProvider({
      clientId: process.env.DROPBOX_CLIENT_ID
    }))

    // Set default provider
    this.manager.setCurrentProvider('github')
  }

  async switchProvider(providerName: string) {
    const provider = this.manager.getProvider(providerName)
    if (!provider) {
      throw new Error(`Provider ${providerName} not found`)
    }

    this.manager.setCurrentProvider(providerName)
    
    // Ensure authentication
    if (!await provider.isAuthenticated()) {
      await provider.authenticate()
    }
  }

  getCurrentProvider() {
    return this.manager.getCurrentProvider()
  }

  listAvailableProviders() {
    return this.manager.listProviders()
  }
}
```

## 🧪 Testing

### Unit Tests

```typescript
import { StorageManager, BaseStorageProvider } from '@tei-iiif-editor/storage-core'

describe('StorageManager', () => {
  let manager: StorageManager
  let mockProvider: BaseStorageProvider

  beforeEach(() => {
    manager = new StorageManager()
    mockProvider = new MockStorageProvider()
  })

  test('should register and retrieve providers', () => {
    manager.registerProvider('test', mockProvider)
    expect(manager.getProvider('test')).toBe(mockProvider)
  })

  test('should set and get current provider', () => {
    manager.registerProvider('test', mockProvider)
    manager.setCurrentProvider('test')
    expect(manager.getCurrentProvider()).toBe(mockProvider)
  })

  test('should throw error for unknown provider', () => {
    expect(() => manager.setCurrentProvider('unknown'))
      .toThrow('Provider unknown not found')
  })
})
```

### Integration Tests

```typescript
describe('Storage Provider Integration', () => {
  test('should authenticate and list files', async () => {
    const provider = new TestStorageProvider()
    
    await provider.authenticate()
    expect(await provider.isAuthenticated()).toBe(true)
    
    const files = await provider.listFiles()
    expect(Array.isArray(files)).toBe(true)
  })
})
```

## 🎯 Design Principles

### Abstraction
The storage layer abstracts away provider-specific details, allowing the application to work with any storage backend.

### Extensibility
New storage providers can be easily added by extending `BaseStorageProvider`.

### Type Safety
Full TypeScript support ensures compile-time validation of storage operations.

### Error Handling
Consistent error handling patterns across all storage operations.

## 🔧 Error Handling

### Common Error Patterns

```typescript
try {
  const files = await provider.listFiles('/documents')
} catch (error) {
  if (error.message === 'Not authenticated') {
    await provider.authenticate()
    // Retry operation
  } else if (error.message.includes('Permission denied')) {
    // Handle permission error
  } else {
    // Handle other errors
  }
}
```

### Custom Error Types

```typescript
class StorageError extends Error {
  constructor(
    message: string,
    public code: string,
    public provider: string
  ) {
    super(message)
    this.name = 'StorageError'
  }
}

class AuthenticationError extends StorageError {
  constructor(provider: string) {
    super('Authentication required', 'AUTH_REQUIRED', provider)
  }
}
```

## 🚀 Performance Considerations

### Caching

```typescript
class CachedStorageProvider extends BaseStorageProvider {
  private cache = new Map<string, any>()
  private cacheTimeout = 5 * 60 * 1000 // 5 minutes

  async listFiles(path?: string): Promise<(StorageFile | StorageFolder)[]> {
    const cacheKey = `list:${path || ''}`
    const cached = this.cache.get(cacheKey)
    
    if (cached && Date.now() - cached.timestamp < this.cacheTimeout) {
      return cached.data
    }

    const data = await this.fetchFiles(path)
    this.cache.set(cacheKey, { data, timestamp: Date.now() })
    return data
  }
}
```

### Batch Operations

```typescript
async function batchUpload(
  provider: StorageProvider, 
  files: Array<{ path: string; content: string }>
): Promise<StorageFile[]> {
  return Promise.all(
    files.map(file => provider.saveFile(file.path, file.content))
  )
}
```

## 📖 Related Packages

- [`@tei-iiif-editor/shared-types`](../shared-types/README.md) - Type definitions
- [`@tei-iiif-editor/storage-github`](../storage-github/README.md) - GitHub implementation
- [`@tei-iiif-editor/editor`](../../apps/editor/README.md) - Main application

## 🤝 Contributing

1. **Follow Interface**: All providers must implement the `StorageProvider` interface
2. **Extend Base Class**: Use `BaseStorageProvider` as the foundation
3. **Add Tests**: Include unit and integration tests
4. **Document Methods**: Add JSDoc comments for all public methods
5. **Handle Errors**: Implement consistent error handling patterns

## 🔗 External References

- [TypeScript Handbook](https://www.typescriptlang.org/docs/) - TypeScript documentation
- [Design Patterns](https://refactoring.guru/design-patterns) - Common design patterns