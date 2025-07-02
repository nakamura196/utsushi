# @tei-iiif-editor/shared-types

Common TypeScript type definitions shared across all packages in the TEI-IIIF Editor monorepo. This package provides a centralized type system ensuring consistency and type safety throughout the application.

## 📦 Installation

```bash
pnpm add @tei-iiif-editor/shared-types
```

Or in a monorepo workspace:

```json
{
  "dependencies": {
    "@tei-iiif-editor/shared-types": "workspace:*"
  }
}
```

## 🏗 Type Categories

### Storage Provider Types

Types for implementing storage providers that can handle file operations across different platforms (GitHub, local filesystem, cloud storage, etc.).

#### Core Interfaces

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

### Authentication Types

Types for handling user authentication and authorization across different providers.

```typescript
interface User {
  id: string
  name: string
  email?: string
  avatar?: string
}

interface AuthProvider {
  getCurrentUser(): Promise<User | null>
  login(): Promise<User>
  logout(): Promise<void>
  getAccessToken(): Promise<string | null>
}
```

### TEI Document Types

Complete type definitions for TEI (Text Encoding Initiative) document structure with IIIF image support.

#### Document Structure

```typescript
interface TEIDocument {
  metadata?: {
    title?: string
    author?: string
    date?: string
  }
  facsimileSameAs?: string
  pages: TEIPage[]
  originalHeader?: any // Preserve original TEI header
  processingInstructions?: string[] // XML processing instructions
}

interface TEIPage {
  id: string
  n: string // Page number
  ulx: number // Upper-left X coordinate
  uly: number // Upper-left Y coordinate
  lrx: number // Lower-right X coordinate
  lry: number // Lower-right Y coordinate
  sameAs?: string // External reference
  graphic?: {
    url: string // IIIF image URL
    width?: string // Original width with units
    height?: string // Original height with units
  }
  zones: TEIZone[] // Visual annotation zones
  lines: TEILine[] // Text lines
}

interface TEIZone {
  id: string
  ulx: number // Upper-left X coordinate
  uly: number // Upper-left Y coordinate
  lrx: number // Lower-right X coordinate
  lry: number // Lower-right Y coordinate
  text?: string // Optional text content
}

interface TEILine {
  corresp: string // Reference to corresponding zone
  n: string // Line number
  type: string // Line type (e.g., 'text', 'heading')
  subtype?: string // Optional subtype
  text: string // Line text content
}
```

## 🔧 Usage Examples

### Implementing a Storage Provider

```typescript
import { StorageProvider, StorageFile, StorageFolder } from '@tei-iiif-editor/shared-types'

class MyStorageProvider implements StorageProvider {
  async isAuthenticated(): Promise<boolean> {
    // Implementation
  }

  async authenticate(): Promise<void> {
    // Implementation
  }

  async listFiles(path?: string): Promise<(StorageFile | StorageFolder)[]> {
    // Implementation
  }

  // ... other methods
}
```

### Working with TEI Documents

```typescript
import { TEIDocument, TEIPage, TEIZone, TEILine } from '@tei-iiif-editor/shared-types'

function createNewPage(pageNumber: string): TEIPage {
  return {
    id: `page-${pageNumber}`,
    n: pageNumber,
    ulx: 0,
    uly: 0,
    lrx: 1000,
    lry: 1000,
    zones: [],
    lines: []
  }
}

function addZoneToPage(page: TEIPage, zone: TEIZone): TEIPage {
  return {
    ...page,
    zones: [...page.zones, zone]
  }
}
```

### Type Guards

```typescript
import { StorageFile, StorageFolder } from '@tei-iiif-editor/shared-types'

function isFile(item: StorageFile | StorageFolder): item is StorageFile {
  return 'content' in item || ('size' in item && item.size !== undefined)
}

function isFolder(item: StorageFile | StorageFolder): item is StorageFolder {
  return 'children' in item
}
```

## 📚 Type Documentation

### Storage Types

| Type | Description | Usage |
|------|-------------|-------|
| `StorageFile` | Represents a file in storage | File operations, content management |
| `StorageFolder` | Represents a folder/directory | Directory navigation, file organization |
| `StorageProvider` | Interface for storage implementations | Creating new storage backends |

### Authentication Types

| Type | Description | Usage |
|------|-------------|-------|
| `User` | User profile information | User management, UI personalization |
| `AuthProvider` | Authentication interface | Implementing auth providers |

### TEI Types

| Type | Description | Usage |
|------|-------------|-------|
| `TEIDocument` | Complete TEI document structure | Document parsing, serialization |
| `TEIPage` | Individual page with coordinates | Page navigation, image mapping |
| `TEIZone` | Visual annotation area | Image annotations, text regions |
| `TEILine` | Text line with metadata | Text editing, transcription |

## 🎯 Design Principles

### Consistency
All types follow consistent naming conventions and structure patterns across the monorepo.

### Extensibility
Interfaces are designed to be easily extended without breaking existing implementations.

### Type Safety
Strict TypeScript types prevent runtime errors and improve developer experience.

### Flexibility
Optional properties and generic types allow for various implementation strategies.

## 🔄 Versioning

This package follows semantic versioning:

- **Major**: Breaking changes to type definitions
- **Minor**: New types or non-breaking additions
- **Patch**: Documentation updates, internal improvements

## 🧪 Testing

Types are validated through:

- **Compilation**: TypeScript compiler ensures type correctness
- **Integration**: Used across all packages to verify compatibility
- **Documentation**: Examples serve as additional validation

## 🤝 Contributing

When adding new types:

1. **Consider Impact**: New types affect all consuming packages
2. **Maintain Compatibility**: Avoid breaking changes when possible
3. **Document Thoroughly**: Add JSDoc comments and usage examples
4. **Follow Conventions**: Use existing patterns and naming schemes

### Adding New Types

```typescript
/**
 * Description of the new type
 */
export interface NewType {
  /** Property description */
  property: string
  /** Optional property description */
  optional?: number
}
```

## 📖 Related Packages

- [`@tei-iiif-editor/storage-core`](../storage-core/README.md) - Core storage functionality
- [`@tei-iiif-editor/storage-github`](../storage-github/README.md) - GitHub storage implementation
- [`@tei-iiif-editor/editor`](../../apps/editor/README.md) - Main application

## 🔗 External References

- [TEI Guidelines](https://tei-c.org/guidelines/) - TEI encoding standards
- [IIIF API](https://iiif.io/api/) - Image API specification
- [TypeScript Handbook](https://www.typescriptlang.org/docs/) - TypeScript documentation