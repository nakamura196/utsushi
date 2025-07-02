# @tei-iiif-editor/storage-github

GitHub storage provider implementation for the TEI-IIIF Editor. This package provides seamless integration with GitHub repositories, allowing users to read, write, and manage TEI files directly in their GitHub repositories.

## 📦 Installation

```bash
pnpm add @tei-iiif-editor/storage-github
```

Or in a monorepo workspace:

```json
{
  "dependencies": {
    "@tei-iiif-editor/storage-github": "workspace:*"
  }
}
```

## 🚀 Features

- **GitHub API Integration**: Full integration with GitHub REST API v3
- **OAuth Authentication**: Secure authentication using GitHub OAuth
- **File Operations**: Read, write, create, and delete files in repositories
- **Repository Management**: List and navigate repository contents
- **Branch Support**: Work with different branches
- **Automatic Commits**: Automatic commit messages for file changes
- **Error Handling**: Comprehensive error handling for GitHub API responses

## 🔧 Configuration

### Basic Setup

```typescript
import { GitHubStorageProvider } from '@tei-iiif-editor/storage-github'

const provider = new GitHubStorageProvider({
  owner: 'username',
  repo: 'my-tei-repository',
  branch: 'main', // optional, defaults to 'main'
  basePath: 'documents' // optional, defaults to repository root
})
```

### Configuration Options

| Option | Type | Required | Default | Description |
|--------|------|----------|---------|-------------|
| `owner` | `string` | Yes | - | GitHub username or organization |
| `repo` | `string` | Yes | - | Repository name |
| `branch` | `string` | No | `'main'` | Branch to work with |
| `basePath` | `string` | No | `''` | Base path within repository |
| `clientId` | `string` | No | - | OAuth client ID (for custom auth) |
| `clientSecret` | `string` | No | - | OAuth client secret (for custom auth) |

## 🔐 Authentication

### Environment Variables

Set up authentication using environment variables:

```bash
GITHUB_TOKEN=your_personal_access_token
# or for OAuth
GITHUB_CLIENT_ID=your_oauth_client_id
GITHUB_CLIENT_SECRET=your_oauth_client_secret
```

### Personal Access Token

For development or server-side usage:

```typescript
process.env.GITHUB_TOKEN = 'ghp_your_personal_access_token'

const provider = new GitHubStorageProvider({
  owner: 'username',
  repo: 'repository'
})

await provider.authenticate()
```

### OAuth Flow (Recommended for web apps)

```typescript
const provider = new GitHubStorageProvider({
  owner: 'username',
  repo: 'repository',
  clientId: process.env.GITHUB_CLIENT_ID,
  clientSecret: process.env.GITHUB_CLIENT_SECRET
})

// This will redirect to GitHub OAuth
await provider.authenticate()
```

## 📖 Usage Examples

### Basic File Operations

```typescript
import { GitHubStorageProvider } from '@tei-iiif-editor/storage-github'

const provider = new GitHubStorageProvider({
  owner: 'myusername',
  repo: 'my-tei-documents'
})

// Authenticate
await provider.authenticate()

// List files in repository root
const files = await provider.listFiles()

// List files in a specific directory
const documentsFiles = await provider.listFiles('documents/')

// Get a specific file
const file = await provider.getFile('documents/manuscript.xml')
console.log(file.content) // TEI XML content

// Save a file
const updatedFile = await provider.saveFile(
  'documents/manuscript.xml',
  '<TEI>...</TEI>'
)

// Delete a file
await provider.deleteFile('documents/old-manuscript.xml')
```

### Working with Different Branches

```typescript
const devProvider = new GitHubStorageProvider({
  owner: 'myusername',
  repo: 'my-tei-documents',
  branch: 'development'
})

const mainProvider = new GitHubStorageProvider({
  owner: 'myusername',
  repo: 'my-tei-documents',
  branch: 'main'
})

// Work on development branch
await devProvider.saveFile('draft.xml', '<TEI>Draft content</TEI>')

// Later, merge to main branch manually or via GitHub
```

### Organizing Files with Base Path

```typescript
const provider = new GitHubStorageProvider({
  owner: 'organization',
  repo: 'medieval-manuscripts',
  basePath: 'collections/latin'
})

// This will save to 'collections/latin/manuscript-1.xml'
await provider.saveFile('manuscript-1.xml', teiContent)

// This will list files in 'collections/latin/'
const files = await provider.listFiles()
```

### Error Handling

```typescript
try {
  const file = await provider.getFile('nonexistent.xml')
} catch (error) {
  if (error.status === 404) {
    console.log('File not found')
  } else if (error.status === 403) {
    console.log('Permission denied')
  } else {
    console.log('Other error:', error.message)
  }
}
```

## 🔧 API Reference

### GitHubStorageProvider

#### Constructor

```typescript
constructor(config: GitHubStorageConfig)
```

#### Methods

##### Authentication Methods

```typescript
async isAuthenticated(): Promise<boolean>
```
Returns whether the provider is currently authenticated.

```typescript
async authenticate(): Promise<void>
```
Performs authentication using either environment token or OAuth flow.

```typescript
async logout(): Promise<void>
```
Clears authentication tokens and logs out.

##### File Operations

```typescript
async listFiles(path?: string): Promise<(StorageFile | StorageFolder)[]>
```
Lists files and folders at the specified path.

```typescript
async getFile(path: string): Promise<StorageFile>
```
Retrieves a file with its content from the repository.

```typescript
async saveFile(path: string, content: string): Promise<StorageFile>
```
Saves or updates a file in the repository. Automatically creates a commit.

```typescript
async deleteFile(path: string): Promise<void>
```
Deletes a file from the repository. Automatically creates a commit.

### Response Types

#### StorageFile (from GitHub)

```typescript
interface StorageFile {
  id: string        // File SHA
  name: string      // Filename
  path: string      // Full path in repository
  size: number      // File size in bytes
  content: string   // Base64 decoded content
}
```

#### StorageFolder (from GitHub)

```typescript
interface StorageFolder {
  id: string        // Folder SHA
  name: string      // Folder name
  path: string      // Full path in repository
  children?: never  // Not populated by GitHub API
}
```

## 🚀 Advanced Usage

### Custom Commit Messages

```typescript
class CustomGitHubProvider extends GitHubStorageProvider {
  async saveFile(path: string, content: string): Promise<StorageFile> {
    // Override to use custom commit message
    const message = `Update ${path} - ${new Date().toISOString()}`
    return await this.saveFileWithMessage(path, content, message)
  }
}
```

### Batch Operations

```typescript
async function batchSave(
  provider: GitHubStorageProvider,
  files: Array<{ path: string; content: string }>
): Promise<void> {
  // Note: GitHub API requires individual commits for each file
  // For true batch operations, consider using Git Trees API
  for (const file of files) {
    await provider.saveFile(file.path, file.content)
    // Add delay to avoid rate limiting
    await new Promise(resolve => setTimeout(resolve, 100))
  }
}
```

### Repository Metadata

```typescript
// Access the underlying Octokit instance for advanced operations
const octokit = (provider as any).octokit

// Get repository information
const { data: repo } = await octokit.repos.get({
  owner: 'username',
  repo: 'repository'
})

console.log(`Repository: ${repo.full_name}`)
console.log(`Stars: ${repo.stargazers_count}`)
console.log(`Last updated: ${repo.updated_at}`)
```

## 🧪 Testing

### Unit Tests

```typescript
import { GitHubStorageProvider } from '@tei-iiif-editor/storage-github'

describe('GitHubStorageProvider', () => {
  let provider: GitHubStorageProvider

  beforeEach(() => {
    provider = new GitHubStorageProvider({
      owner: 'testuser',
      repo: 'testrepo'
    })
  })

  test('should configure correctly', () => {
    expect(provider.config.owner).toBe('testuser')
    expect(provider.config.repo).toBe('testrepo')
    expect(provider.config.branch).toBe('main')
  })

  test('should not be authenticated initially', async () => {
    expect(await provider.isAuthenticated()).toBe(false)
  })
})
```

### Integration Tests

```typescript
describe('GitHub Integration', () => {
  let provider: GitHubStorageProvider

  beforeAll(async () => {
    provider = new GitHubStorageProvider({
      owner: process.env.TEST_GITHUB_OWNER!,
      repo: process.env.TEST_GITHUB_REPO!
    })
    await provider.authenticate()
  })

  test('should list files', async () => {
    const files = await provider.listFiles()
    expect(Array.isArray(files)).toBe(true)
  })

  test('should save and retrieve file', async () => {
    const content = '<TEI>Test content</TEI>'
    const path = 'test-file.xml'

    await provider.saveFile(path, content)
    const file = await provider.getFile(path)
    
    expect(file.content).toBe(content)
    
    // Cleanup
    await provider.deleteFile(path)
  })
})
```

## 🚨 Rate Limiting

GitHub API has rate limits:

- **Authenticated requests**: 5,000 per hour
- **Unauthenticated requests**: 60 per hour

The provider automatically handles rate limiting:

```typescript
// Built-in rate limit handling
try {
  await provider.saveFile('document.xml', content)
} catch (error) {
  if (error.status === 403 && error.message.includes('rate limit')) {
    // Wait and retry logic is built-in
    console.log('Rate limited, retrying...')
  }
}
```

## 🔒 Security Considerations

### Token Storage

- **Never commit tokens** to your repository
- Use environment variables or secure vaults
- Rotate tokens regularly
- Use minimal scope permissions

### Permissions

Required GitHub permissions:

- **Read access**: `repo` or `public_repo` scope
- **Write access**: `repo` scope
- **Organization repos**: May require additional permissions

### Best Practices

```typescript
// ✅ Good - Use environment variables
const provider = new GitHubStorageProvider({
  owner: process.env.GITHUB_OWNER!,
  repo: process.env.GITHUB_REPO!
})

// ❌ Bad - Hardcoded credentials
const provider = new GitHubStorageProvider({
  owner: 'myusername',
  repo: 'secret-repository'
})
```

## 🐛 Troubleshooting

### Common Issues

#### Authentication Errors

```typescript
// Error: "Bad credentials"
// Solution: Check your token and permissions
await provider.authenticate()
```

#### File Not Found

```typescript
// Error: 404 - "Not Found"
// Check path and repository permissions
const files = await provider.listFiles()
console.log('Available files:', files.map(f => f.path))
```

#### Large File Handling

```typescript
// GitHub has a 100MB file size limit
// For large files, consider Git LFS integration
if (content.length > 100 * 1024 * 1024) {
  throw new Error('File too large for GitHub API')
}
```

### Debug Mode

```typescript
// Enable debug logging
process.env.DEBUG = 'github-storage'

const provider = new GitHubStorageProvider(config)
// Now all API calls will be logged
```

## 📖 Related Packages

- [`@tei-iiif-editor/shared-types`](../shared-types/README.md) - Type definitions
- [`@tei-iiif-editor/storage-core`](../storage-core/README.md) - Core storage functionality
- [`@tei-iiif-editor/editor`](../../apps/editor/README.md) - Main application

## 🤝 Contributing

1. **Follow GitHub API best practices**
2. **Handle rate limiting gracefully**
3. **Add tests for new features**
4. **Document any breaking changes**
5. **Consider security implications**

## 🔗 External References

- [GitHub REST API](https://docs.github.com/en/rest) - Official GitHub API documentation
- [Octokit.js](https://github.com/octokit/octokit.js) - GitHub API client library
- [GitHub OAuth](https://docs.github.com/en/developers/apps/building-oauth-apps) - OAuth setup guide
- [Personal Access Tokens](https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/creating-a-personal-access-token) - Token creation guide