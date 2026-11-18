# CLAUDE.md

## 最初に: あなたは誰の Claude か

このリポジトリは、作業する人ごとに Claude の役割が違う。先に確かめる（`gh api user --jq .login`）。

- **`nakamura196`（中村）以外の人の Claude なら、この節の下は参考として読むだけにし、[`CONTRIBUTING.md`](CONTRIBUTING.md) に従う。**
  - 手伝うのは、Issue の作業をしてプルリクエストを出すところまで。**main に入ると本番（東洋文庫の方が毎日使っている）に出る**ので、main への push とマージはしない
  - GitHub 上の翻刻データ（TEI のリポジトリ）を書き換えない。試すのは CONTRIBUTING.md のとおり手元に取ってきたファイルで
  - `.env*` や鍵のファイルを作らない・中身を表示しない
  - 相手は開発の練習中。答えを全部書かず、どこを見ればよいか・どう確かめるかを先に示す
- **`nakamura196` なら、以下すべてに従う**
- どちらか分からないときは、中村以外として振る舞う（できることが少ない側に倒す）

## Project Information

This is a TEI/OCR Editor monorepo built with Next.js and TypeScript. It provides a web-based editor for TEI/XML documents with OCR text correction and image viewing capabilities.

## Technology Stack

- **Framework**: Next.js 15.3.4 with App Router
- **Language**: TypeScript 5.8.3
- **Styling**: Tailwind CSS 4.1.11 with dark mode support
- **Package Manager**: pnpm 9.15.2
- **Monorepo Tool**: Turborepo
- **Node Version**: >=18

## Monorepo Structure

```
/
├── apps/
│   └── editor/          # Main Next.js application
├── packages/
│   ├── shared-types/    # Shared TypeScript types
│   ├── storage-core/    # Storage provider interfaces
│   └── storage-github/  # GitHub storage implementation
├── turbo.json          # Turborepo configuration
├── pnpm-workspace.yaml # pnpm workspace configuration
└── package.json        # Root package.json
```

## Important Commands

### Development
- `pnpm dev` - Start development server (runs turbo dev)
- `pnpm build` - Build all packages and apps
- `pnpm test` - Run all tests
- `pnpm lint` - Run linting checks
- `pnpm type-check` - Run TypeScript type checking

**Note**: Before committing, ALWAYS run `pnpm lint` and `pnpm type-check`. These are enforced by Husky git hooks.

### Testing (in apps/editor)
- `pnpm test` - Run tests
- `pnpm test:watch` - Run tests in watch mode
- `pnpm test:coverage` - Run tests with coverage

## Key Configuration Files

### Next.js Configuration (`apps/editor/next.config.js`)
- Internationalization with next-intl
- Transpiles workspace packages
- Allows all image domains for IIIF support

### TypeScript Configuration (`apps/editor/tsconfig.json`)
- Strict mode enabled
- Path alias: `@/*` maps to app root
- Target: ES2018 for compatibility

### Tailwind Configuration (`apps/editor/tailwind.config.js`)
- Dark mode: class-based
- Content paths configured for app directory

### Vitest Configuration (`apps/editor/vitest.config.mts`)
- Two projects: `app` (jsdom, stubs in `vitest.setup.js`) and `worker` (Node, the API Worker)
- `pnpm test` runs both; `pnpm test:api` only the Worker
- Module stubs live in `__mocks__/` and are wired up as aliases in the config

## Authentication Setup

The app uses NextAuth.js v4 with GitHub OAuth provider.

### Required Environment Variables
```
# GitHub OAuth App settings
GITHUB_CLIENT_ID=your_github_client_id
GITHUB_CLIENT_SECRET=your_github_client_secret

# NextAuth Configuration
NEXTAUTH_URL=http://localhost:3000  # Change for production
NEXTAUTH_SECRET=your_random_secret_here

# Optional: Base URL for metadata generation
NEXT_PUBLIC_BASE_URL=http://localhost:3000
```

### GitHub OAuth Scopes
- `repo` - Full repository access
- `read:user` - Read user profile data

## API Routes

### `/api/auth/[...nextauth]`
- NextAuth.js authentication endpoints
- Handles GitHub OAuth flow

### `/api/github/repos`
- GET: List authenticated user's repositories, one page (100) at a time
  - Query params: `page` (optional, default 1)
- Returns: `repos`, `page`, `lastPage` (the browser loads page 1, then the rest in parallel via `lib/github-repos.ts`)
- Auth: Required (GitHub access token)

### `/api/github/files`
- GET: List files/directories in a GitHub repository
  - Query params: `owner`, `repo`, `path` (optional)
- PUT: Create or update a file in GitHub
  - Body: `owner`, `repo`, `path`, `content`, `message`, `sha` (for updates)
- Auth: Required (GitHub access token)

## Internationalization (i18n)

### Supported Locales
- English (`en`) - default
- Japanese (`ja`)

### Configuration
- Routing: `/src/i18n/routing.ts`
- Messages: `/messages/en.json`, `/messages/ja.json`
- Middleware: Handles locale detection and routing

### URL Structure
- `/` - Redirects to default locale
- `/[locale]/` - Locale-specific routes (e.g., `/en/editor`, `/ja/editor`)

## Key Features

### TEI/XML Editor
- Parse and edit TEI/XML documents
- Zone-based editing with visual overlays
- Line editing with metadata preservation
- Preserves original TEI header and processing instructions

### IIIF Image Viewer
- OpenSeadragon integration
- Annotorious for annotations
- Zone overlay visualization
- Drag and resize capabilities

### GitHub Integration
- Browse user repositories
- Navigate file structure
- Load and save TEI files
- Commit changes with messages

### Theme Support
- Light/dark mode toggle
- System preference detection
- Persistent theme selection

## Testing Strategy

- Unit tests for TEI parser (`__tests__/tei-parser.test.ts`)
- Jest with Testing Library for React components
- Mock window.matchMedia for theme testing

## Build and Deployment

### Build Process
1. Turborepo handles dependency graph
2. Packages built before apps
3. Next.js production build with optimizations

### Deployment Considerations
- Set production environment variables
- Configure NEXTAUTH_URL for production domain
- Ensure GitHub OAuth callback URL matches production

## Development Patterns

### Type Safety
- Shared types in `@tei-iiif-editor/shared-types`
- Strict TypeScript configuration
- Type augmentation for NextAuth

### Component Structure
- Server components by default
- Client components marked with 'use client'
- Providers wrapped at layout level

### State Management
- React Context for theme and session
- Local state for UI interactions
- GitHub API for persistent storage

## Security Notes

- GitHub OAuth for authentication
- Access tokens stored securely in JWT
- API routes check authentication
- CORS handled by Next.js

## Performance Optimizations

- Image optimization with Next.js Image
- Code splitting with dynamic imports
- Caching GitHub API responses
- Turbo caching for builds