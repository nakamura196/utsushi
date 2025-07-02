# API Documentation

This document provides comprehensive API documentation for the TEI-IIIF Editor, including REST endpoints, data schemas, and integration patterns.

## Table of Contents

- [Authentication](#authentication)
- [GitHub Integration](#github-integration)
- [TEI Parser](#tei-parser)
- [Storage Providers](#storage-providers)
- [Data Schemas](#data-schemas)
- [Error Handling](#error-handling)

## Authentication

### NextAuth.js Endpoints

The application uses NextAuth.js for authentication with GitHub OAuth.

#### `GET/POST /api/auth/[...nextauth]`

NextAuth.js dynamic route handler for all authentication operations.

**Supported operations:**
- `GET /api/auth/signin` - Sign in page
- `GET /api/auth/signout` - Sign out page
- `GET /api/auth/session` - Get current session
- `GET /api/auth/providers` - List available providers
- `POST /api/auth/signin/github` - GitHub OAuth signin
- `GET /api/auth/callback/github` - GitHub OAuth callback

**Response Example:**
```json
{
  "user": {
    "id": "12345",
    "name": "John Doe",
    "email": "john@example.com",
    "image": "https://avatars.githubusercontent.com/u/12345"
  },
  "expires": "2024-01-01T00:00:00.000Z"
}
```

## GitHub Integration

### Repository Files

#### `GET /api/github/files`

Lists files in a GitHub repository or retrieves a specific file.

**Query Parameters:**
- `owner` (required): Repository owner
- `repo` (required): Repository name
- `path` (optional): File or directory path
- `ref` (optional): Branch or commit reference

**Examples:**
```
GET /api/github/files?owner=username&repo=documents
GET /api/github/files?owner=username&repo=documents&path=manuscript.xml
```

**Response for directory listing:**
```json
[
  {
    "name": "manuscript.xml",
    "path": "manuscript.xml",
    "type": "file",
    "size": 1024,
    "sha": "abc123..."
  },
  {
    "name": "images",
    "path": "images",
    "type": "dir",
    "sha": "def456..."
  }
]
```

**Response for file content:**
```json
{
  "name": "manuscript.xml",
  "path": "manuscript.xml",
  "type": "file",
  "size": 1024,
  "content": {
    "content": "base64-encoded-content",
    "encoding": "base64"
  },
  "sha": "abc123..."
}
```

### Repository Management

#### `GET /api/github/repos`

Lists repositories accessible to the authenticated user.

**Query Parameters:**
- `type` (optional): Repository type (`all`, `owner`, `public`, `private`)
- `sort` (optional): Sort by (`created`, `updated`, `pushed`, `full_name`)
- `direction` (optional): Sort direction (`asc`, `desc`)

**Response:**
```json
[
  {
    "id": 123456,
    "name": "my-tei-documents",
    "full_name": "username/my-tei-documents",
    "private": false,
    "html_url": "https://github.com/username/my-tei-documents",
    "description": "Collection of TEI documents",
    "updated_at": "2024-01-01T00:00:00Z"
  }
]
```

### File Operations

#### `POST /api/github/save`

Saves a file to a GitHub repository.

**Request Body:**
```json
{
  "owner": "username",
  "repo": "documents",
  "path": "manuscript.xml",
  "content": "<TEI>...</TEI>",
  "message": "Update manuscript",
  "branch": "main"
}
```

**Response:**
```json
{
  "content": {
    "name": "manuscript.xml",
    "path": "manuscript.xml",
    "sha": "new-sha-hash"
  },
  "commit": {
    "sha": "commit-sha-hash",
    "html_url": "https://github.com/username/documents/commit/commit-sha"
  }
}
```

#### `DELETE /api/github/files`

Deletes a file from a GitHub repository.

**Query Parameters:**
- `owner` (required): Repository owner
- `repo` (required): Repository name
- `path` (required): File path
- `message` (optional): Commit message

**Response:**
```json
{
  "commit": {
    "sha": "commit-sha-hash",
    "html_url": "https://github.com/username/documents/commit/commit-sha"
  }
}
```

## TEI Parser

### Client-side TEI Parsing

The TEI parser is available as a utility library for parsing and generating TEI XML.

#### `parseTEIXML(xmlString: string): Promise<TEIDocument>`

Parses a TEI XML string into a structured document object.

**Parameters:**
- `xmlString`: Raw TEI XML content

**Returns:** Promise resolving to `TEIDocument`

**Example:**
```typescript
import { parseTEIXML } from '@/lib/tei-parser'

const xmlContent = `
<?xml version="1.0" encoding="UTF-8"?>
<TEI xmlns="http://www.tei-c.org/ns/1.0">
  <teiHeader>
    <fileDesc>
      <titleStmt>
        <title>Manuscript Title</title>
      </titleStmt>
    </fileDesc>
  </teiHeader>
  <facsimile>
    <surface xml:id="page1" n="1">
      <graphic url="https://example.com/page1.jpg"/>
      <zone xml:id="zone1" ulx="100" uly="100" lrx="200" lry="200"/>
    </surface>
  </facsimile>
  <text>
    <body>
      <div>
        <l n="1" corresp="#zone1">First line of text</l>
      </div>
    </body>
  </text>
</TEI>
`

const document = await parseTEIXML(xmlContent)
```

#### `generateTEIXML(document: TEIDocument): string`

Generates TEI XML from a structured document object.

**Parameters:**
- `document`: TEI document structure

**Returns:** TEI XML string

**Example:**
```typescript
import { generateTEIXML } from '@/lib/tei-parser'

const document: TEIDocument = {
  metadata: {
    title: "Manuscript Title",
    author: "Author Name"
  },
  pages: [
    {
      id: "page1",
      n: "1",
      ulx: 0,
      uly: 0,
      lrx: 1000,
      lry: 1000,
      graphic: {
        url: "https://example.com/page1.jpg"
      },
      zones: [
        {
          id: "zone1",
          ulx: 100,
          uly: 100,
          lrx: 200,
          lry: 200
        }
      ],
      lines: [
        {
          corresp: "#zone1",
          n: "1",
          type: "text",
          text: "First line of text"
        }
      ]
    }
  ]
}

const xmlString = generateTEIXML(document)
```

## Storage Providers

### Storage Provider Interface

All storage providers implement the following interface:

```typescript
interface StorageProvider {
  // Authentication
  isAuthenticated(): Promise<boolean>
  authenticate(): Promise<void>
  logout(): Promise<void>

  // File operations
  listFiles(path?: string): Promise<(StorageFile | StorageFolder)[]>
  getFile(path: string): Promise<StorageFile>
  saveFile(path: string, content: string): Promise<StorageFile>
  deleteFile(path: string): Promise<void>
  
  // Optional operations
  createFolder?(path: string): Promise<StorageFolder>
  moveFile?(oldPath: string, newPath: string): Promise<StorageFile>
  copyFile?(sourcePath: string, targetPath: string): Promise<StorageFile>
}
```

### GitHub Storage Provider

#### Configuration

```typescript
interface GitHubStorageConfig {
  owner: string
  repo: string
  branch?: string
  basePath?: string
  clientId?: string
  clientSecret?: string
}
```

#### Usage

```typescript
import { GitHubStorageProvider } from '@tei-iiif-editor/storage-github'

const provider = new GitHubStorageProvider({
  owner: 'username',
  repo: 'repository',
  branch: 'main'
})

await provider.authenticate()
const files = await provider.listFiles()
```

## Data Schemas

### TEI Document Structure

```typescript
interface TEIDocument {
  metadata?: {
    title?: string
    author?: string
    date?: string
  }
  facsimileSameAs?: string
  pages: TEIPage[]
  originalHeader?: any
  processingInstructions?: string[]
}

interface TEIPage {
  id: string
  n: string
  ulx: number
  uly: number
  lrx: number
  lry: number
  sameAs?: string
  graphic?: {
    url: string
    width?: string
    height?: string
  }
  zones: TEIZone[]
  lines: TEILine[]
}

interface TEIZone {
  id: string
  ulx: number
  uly: number
  lrx: number
  lry: number
  text?: string
}

interface TEILine {
  corresp: string
  n: string
  type: string
  subtype?: string
  text: string
}
```

### Storage Types

```typescript
interface StorageFile {
  id: string
  name: string
  path: string
  size?: number
  lastModified?: Date
  content?: string
}

interface StorageFolder {
  id: string
  name: string
  path: string
  children?: (StorageFile | StorageFolder)[]
}
```

### User Authentication

```typescript
interface User {
  id: string
  name: string
  email?: string
  avatar?: string
}
```

## Error Handling

### Standard Error Format

All API endpoints return errors in a consistent format:

```json
{
  "error": {
    "code": "ERROR_CODE",
    "message": "Human-readable error message",
    "details": "Additional error details (optional)"
  }
}
```

### Common Error Codes

| Code | HTTP Status | Description |
|------|-------------|-------------|
| `UNAUTHORIZED` | 401 | User not authenticated |
| `FORBIDDEN` | 403 | User lacks necessary permissions |
| `NOT_FOUND` | 404 | Resource not found |
| `INVALID_REQUEST` | 400 | Malformed request |
| `RATE_LIMITED` | 429 | Too many requests |
| `INTERNAL_ERROR` | 500 | Server error |
| `GITHUB_API_ERROR` | 502 | GitHub API error |
| `PARSE_ERROR` | 400 | TEI XML parsing error |

### GitHub-specific Errors

```json
{
  "error": {
    "code": "GITHUB_API_ERROR",
    "message": "Repository not found",
    "details": {
      "status": 404,
      "url": "https://api.github.com/repos/user/repo",
      "documentation_url": "https://docs.github.com/rest/repos/repos#get-a-repository"
    }
  }
}
```

### Client Error Handling

```typescript
try {
  const response = await fetch('/api/github/files?owner=user&repo=repo')
  const data = await response.json()
  
  if (!response.ok) {
    throw new Error(data.error.message)
  }
  
  return data
} catch (error) {
  console.error('API Error:', error.message)
  // Handle error appropriately
}
```

## Rate Limiting

### GitHub API Limits

- **Authenticated requests**: 5,000 per hour
- **Unauthenticated requests**: 60 per hour
- **Secondary rate limits**: 100 requests per minute for content creation

### Rate Limit Headers

GitHub API responses include rate limit information:

```
x-ratelimit-limit: 5000
x-ratelimit-remaining: 4999
x-ratelimit-reset: 1640995200
x-ratelimit-used: 1
```

### Client-side Handling

```typescript
async function apiCall(url: string) {
  const response = await fetch(url)
  
  if (response.status === 429) {
    const resetTime = parseInt(response.headers.get('x-ratelimit-reset') || '0')
    const waitTime = (resetTime * 1000) - Date.now()
    
    if (waitTime > 0) {
      await new Promise(resolve => setTimeout(resolve, waitTime))
      return apiCall(url) // Retry
    }
  }
  
  return response
}
```

## Webhooks

### GitHub Webhook Support

The application can receive GitHub webhooks for real-time updates:

#### `POST /api/webhooks/github`

Processes GitHub webhook events.

**Supported Events:**
- `push` - Repository push events
- `create` - Branch/tag creation
- `delete` - Branch/tag deletion

**Webhook Payload Example:**
```json
{
  "ref": "refs/heads/main",
  "repository": {
    "name": "my-tei-documents",
    "full_name": "username/my-tei-documents"
  },
  "commits": [
    {
      "id": "commit-sha",
      "message": "Update manuscript.xml",
      "modified": ["manuscript.xml"]
    }
  ]
}
```

## OpenAPI Specification

The complete OpenAPI specification is available at `/api/docs` when running in development mode.

### Generating API Documentation

```bash
# Generate OpenAPI spec
pnpm run generate-api-docs

# Serve interactive documentation
pnpm run serve-docs
```

## SDK Usage

### JavaScript/TypeScript SDK

```typescript
import { TEIEditor } from '@tei-iiif-editor/sdk'

const editor = new TEIEditor({
  apiUrl: 'https://your-api-url.com',
  authToken: 'your-auth-token'
})

// Load document from GitHub
const document = await editor.loadFromGitHub({
  owner: 'username',
  repo: 'repository',
  path: 'manuscript.xml'
})

// Save changes
await editor.save(document)
```

### Python SDK

```python
from tei_iiif_editor import TEIEditor

editor = TEIEditor(
    api_url="https://your-api-url.com",
    auth_token="your-auth-token"
)

# Load document
document = editor.load_from_github(
    owner="username",
    repo="repository",
    path="manuscript.xml"
)

# Save changes
editor.save(document)
```