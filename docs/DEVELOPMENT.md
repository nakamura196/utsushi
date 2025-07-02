# Development Guide

This guide provides comprehensive information for developers contributing to the TEI-IIIF Editor project.

## Table of Contents

- [Development Environment](#development-environment)
- [Project Structure](#project-structure)
- [Development Workflow](#development-workflow)
- [Coding Standards](#coding-standards)
- [Testing](#testing)
- [Building and Deployment](#building-and-deployment)
- [Contributing](#contributing)
- [Troubleshooting](#troubleshooting)

## Development Environment

### Prerequisites

- **Node.js**: Version 18 or higher
- **pnpm**: Version 9.15.2 or higher (package manager)
- **Git**: For version control
- **VS Code**: Recommended IDE with extensions
- **GitHub Account**: For OAuth integration during development

### Recommended VS Code Extensions

```json
{
  "recommendations": [
    "ms-vscode.vscode-typescript-next",
    "bradlc.vscode-tailwindcss",
    "esbenp.prettier-vscode",
    "ms-vscode.vscode-eslint",
    "ms-vscode.vscode-jest",
    "ms-vscode.vscode-json",
    "redhat.vscode-xml",
    "ms-vscode.vscode-markdown"
  ]
}
```

### Environment Setup

1. **Clone the repository**:
   ```bash
   git clone <repository-url>
   cd tei-iiif-editor-monorepo
   ```

2. **Install dependencies**:
   ```bash
   pnpm install
   ```

3. **Set up environment variables**:
   ```bash
   cp apps/editor/.env.example apps/editor/.env.local
   ```

4. **Configure GitHub OAuth** (optional but recommended):
   - Create a GitHub OAuth App in your GitHub settings
   - Set the authorization callback URL to `http://localhost:3000/api/auth/callback/github`
   - Add your credentials to `.env.local`:
     ```bash
     GITHUB_CLIENT_ID=your_client_id
     GITHUB_CLIENT_SECRET=your_client_secret
     NEXTAUTH_SECRET=your_random_secret
     NEXTAUTH_URL=http://localhost:3000
     ```

5. **Start development servers**:
   ```bash
   pnpm dev
   ```

## Project Structure

### Monorepo Organization

```
tei-iiif-editor-monorepo/
├── apps/
│   └── editor/                    # Main Next.js application
│       ├── app/                   # Next.js App Router
│       ├── components/            # React components
│       ├── lib/                   # Utility libraries
│       └── types/                 # App-specific types
├── packages/
│   ├── shared-types/              # Common TypeScript types
│   ├── storage-core/              # Storage abstraction layer
│   └── storage-github/            # GitHub storage implementation
├── docs/                          # Documentation
├── turbo.json                     # Turborepo configuration
├── package.json                   # Root package configuration
└── pnpm-workspace.yaml           # pnpm workspace configuration
```

### Key Directories

#### `apps/editor/`
The main Next.js application containing:

- **`app/`**: Next.js App Router pages and API routes
- **`components/`**: Reusable React components organized by feature
- **`lib/`**: Utility functions and configuration
- **`types/`**: Application-specific TypeScript definitions
- **`public/`**: Static assets

#### `packages/`
Shared packages used across the monorepo:

- **`shared-types/`**: Common TypeScript interfaces and types
- **`storage-core/`**: Abstract storage provider implementation
- **`storage-github/`**: GitHub-specific storage provider

### Component Organization

```
components/
├── auth/                          # Authentication components
│   ├── GitHubSignIn.tsx
│   └── UserProfile.tsx
├── editor/                        # Editor-specific components
│   ├── TEIEditor.tsx
│   ├── ImageViewer.tsx
│   └── LineEditor.tsx
├── layout/                        # Layout components
│   ├── Header.tsx
│   ├── Footer.tsx
│   └── Navigation.tsx
└── ui/                           # Reusable UI components
    ├── Button.tsx
    ├── Modal.tsx
    └── Loading.tsx
```

## Development Workflow

### Git Workflow

1. **Create a feature branch**:
   ```bash
   git checkout -b feature/your-feature-name
   ```

2. **Make your changes** following the coding standards

3. **Run tests and linting**:
   ```bash
   pnpm test
   pnpm lint
   pnpm type-check
   ```

4. **Commit your changes** using conventional commits:
   ```bash
   git add .
   git commit -m "feat: add new storage provider interface"
   ```

5. **Push and create a pull request**:
   ```bash
   git push origin feature/your-feature-name
   ```

### Conventional Commits

We use conventional commits for consistent commit messages:

- `feat:` New features
- `fix:` Bug fixes
- `docs:` Documentation changes
- `style:` Code style changes (formatting, etc.)
- `refactor:` Code refactoring
- `test:` Adding or updating tests
- `chore:` Maintenance tasks

Examples:
```bash
git commit -m "feat(storage): add Dropbox storage provider"
git commit -m "fix(editor): resolve annotation positioning issue"
git commit -m "docs: update API documentation"
```

### Development Scripts

#### Root Level Scripts

```bash
# Start all development servers
pnpm dev

# Build all packages and apps
pnpm build

# Run tests across all packages
pnpm test

# Lint all packages
pnpm lint

# Type check all packages
pnpm type-check
```

#### App-specific Scripts

```bash
# In apps/editor/
pnpm dev          # Start Next.js dev server
pnpm build        # Build for production
pnpm start        # Start production server
pnpm test         # Run Jest tests
pnpm test:watch   # Run tests in watch mode
pnpm test:coverage # Run tests with coverage
```

### Hot Reloading

The development environment supports hot reloading:

- **Frontend changes**: Automatic refresh in browser
- **Package changes**: Automatic rebuilding and reloading
- **Type changes**: Automatic type checking

## Coding Standards

### TypeScript Configuration

All packages use strict TypeScript configuration:

```json
{
  "compilerOptions": {
    "strict": true,
    "noUnusedLocals": true,
    "noUnusedParameters": true,
    "noImplicitReturns": true,
    "noFallthroughCasesInSwitch": true
  }
}
```

### ESLint Configuration

We use ESLint with Next.js recommended rules:

```json
{
  "extends": [
    "next/core-web-vitals",
    "@typescript-eslint/recommended"
  ],
  "rules": {
    "@typescript-eslint/no-unused-vars": "error",
    "@typescript-eslint/no-explicit-any": "warn"
  }
}
```

### Code Style Guidelines

#### Component Structure

```typescript
// ComponentName.tsx
import { ReactNode } from 'react'

interface ComponentNameProps {
  children?: ReactNode
  className?: string
  // Other props...
}

export function ComponentName({ 
  children, 
  className = '', 
  ...props 
}: ComponentNameProps) {
  return (
    <div className={`base-styles ${className}`} {...props}>
      {children}
    </div>
  )
}

// Export component as default if it's the main export
export default ComponentName
```

#### Hook Patterns

```typescript
// useCustomHook.ts
import { useState, useEffect } from 'react'

interface UseCustomHookOptions {
  initialValue?: string
}

export function useCustomHook(options: UseCustomHookOptions = {}) {
  const [value, setValue] = useState(options.initialValue || '')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<Error | null>(null)

  useEffect(() => {
    // Effect logic
  }, [])

  return {
    value,
    setValue,
    loading,
    error
  }
}
```

#### API Route Structure

```typescript
// app/api/example/route.ts
import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'

export async function GET(request: NextRequest) {
  try {
    const session = await getServerSession()
    
    if (!session) {
      return NextResponse.json(
        { error: 'Unauthorized' },
        { status: 401 }
      )
    }

    // API logic here
    return NextResponse.json({ data: 'success' })
  } catch (error) {
    console.error('API Error:', error)
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    )
  }
}
```

### CSS and Styling

#### Tailwind CSS Usage

```typescript
// Use Tailwind classes with proper organization
<div className={cn(
  // Layout
  "flex items-center justify-between",
  // Spacing
  "p-4 m-2",
  // Colors
  "bg-white text-gray-900",
  // Responsive
  "md:p-6 lg:p-8",
  // States
  "hover:bg-gray-50 focus:ring-2",
  // Custom classes
  className
)}>
```

#### Component Variants

```typescript
// Use cva (class-variance-authority) for component variants
import { cva, type VariantProps } from 'class-variance-authority'

const buttonVariants = cva(
  "inline-flex items-center justify-center rounded-md text-sm font-medium transition-colors",
  {
    variants: {
      variant: {
        default: "bg-primary text-primary-foreground hover:bg-primary/90",
        destructive: "bg-destructive text-destructive-foreground hover:bg-destructive/90",
        outline: "border border-input hover:bg-accent hover:text-accent-foreground",
      },
      size: {
        default: "h-10 px-4 py-2",
        sm: "h-9 rounded-md px-3",
        lg: "h-11 rounded-md px-8",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
)

interface ButtonProps extends VariantProps<typeof buttonVariants> {
  // Other props
}
```

## Testing

### Testing Strategy

We use a comprehensive testing approach:

- **Unit Tests**: Individual functions and components
- **Integration Tests**: Component interactions and API endpoints
- **E2E Tests**: Full user workflows (planned)

### Jest Configuration

```javascript
// jest.config.js
module.exports = {
  testEnvironment: 'jsdom',
  setupFilesAfterEnv: ['<rootDir>/jest.setup.js'],
  moduleNameMapping: {
    '^@/(.*)$': '<rootDir>/$1',
  },
  collectCoverageFrom: [
    'components/**/*.{ts,tsx}',
    'lib/**/*.{ts,tsx}',
    'app/**/*.{ts,tsx}',
    '!**/*.d.ts',
  ],
  coverageThreshold: {
    global: {
      branches: 70,
      functions: 70,
      lines: 70,
      statements: 70,
    },
  },
}
```

### Test Examples

#### Component Testing

```typescript
// __tests__/components/Button.test.tsx
import { render, screen, fireEvent } from '@testing-library/react'
import { Button } from '@/components/ui/Button'

describe('Button', () => {
  test('renders with correct text', () => {
    render(<Button>Click me</Button>)
    expect(screen.getByText('Click me')).toBeInTheDocument()
  })

  test('calls onClick handler', () => {
    const handleClick = jest.fn()
    render(<Button onClick={handleClick}>Click me</Button>)
    
    fireEvent.click(screen.getByText('Click me'))
    expect(handleClick).toHaveBeenCalledTimes(1)
  })

  test('applies custom className', () => {
    render(<Button className="custom-class">Click me</Button>)
    expect(screen.getByText('Click me')).toHaveClass('custom-class')
  })
})
```

#### Hook Testing

```typescript
// __tests__/hooks/useStorage.test.ts
import { renderHook, act } from '@testing-library/react'
import { useStorage } from '@/hooks/useStorage'

describe('useStorage', () => {
  test('initializes with default values', () => {
    const { result } = renderHook(() => useStorage())
    
    expect(result.current.files).toEqual([])
    expect(result.current.loading).toBe(false)
    expect(result.current.error).toBeNull()
  })

  test('loads files successfully', async () => {
    const { result } = renderHook(() => useStorage())
    
    await act(async () => {
      await result.current.loadFiles()
    })
    
    expect(result.current.loading).toBe(false)
    expect(result.current.files.length).toBeGreaterThan(0)
  })
})
```

#### API Testing

```typescript
// __tests__/api/github.test.ts
import { NextRequest } from 'next/server'
import { GET } from '@/app/api/github/files/route'

// Mock the dependencies
jest.mock('next-auth', () => ({
  getServerSession: jest.fn(() => ({
    user: { id: '123', name: 'Test User' }
  }))
}))

describe('/api/github/files', () => {
  test('returns files for authenticated user', async () => {
    const request = new NextRequest('http://localhost/api/github/files?owner=test&repo=test')
    const response = await GET(request)
    const data = await response.json()
    
    expect(response.status).toBe(200)
    expect(Array.isArray(data)).toBe(true)
  })

  test('returns 401 for unauthenticated user', async () => {
    // Mock unauthenticated session
    jest.mocked(getServerSession).mockResolvedValueOnce(null)
    
    const request = new NextRequest('http://localhost/api/github/files')
    const response = await GET(request)
    
    expect(response.status).toBe(401)
  })
})
```

### Running Tests

```bash
# Run all tests
pnpm test

# Run tests in watch mode
pnpm test:watch

# Run tests with coverage
pnpm test:coverage

# Run specific test file
pnpm test Button.test.tsx

# Run tests matching pattern
pnpm test --testNamePattern="should render"
```

## Building and Deployment

### Build Process

The build process uses Turborepo for efficient caching:

```bash
# Build all packages and applications
pnpm build

# Build specific package
pnpm build --filter=@tei-iiif-editor/editor

# Build with dependencies
pnpm build --filter=@tei-iiif-editor/editor...
```

### Production Build

```bash
# Build for production
pnpm build

# Test production build locally
cd apps/editor
pnpm start
```

### Docker Support

```dockerfile
# Dockerfile
FROM node:18-alpine AS base
RUN npm install -g pnpm

FROM base AS deps
WORKDIR /app
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY packages/ ./packages/
COPY apps/editor/package.json ./apps/editor/
RUN pnpm install --frozen-lockfile

FROM base AS builder
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN pnpm build

FROM base AS runner
WORKDIR /app
ENV NODE_ENV production
RUN addgroup --system --gid 1001 nodejs
RUN adduser --system --uid 1001 nextjs

COPY --from=builder /app/apps/editor/public ./apps/editor/public
COPY --from=builder --chown=nextjs:nodejs /app/apps/editor/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/apps/editor/.next/static ./apps/editor/.next/static

USER nextjs
EXPOSE 3000
ENV PORT 3000

CMD ["node", "apps/editor/server.js"]
```

### Environment Variables for Production

```bash
# Production environment variables
NODE_ENV=production
NEXTAUTH_URL=https://your-domain.com
NEXTAUTH_SECRET=your-production-secret
GITHUB_CLIENT_ID=your-production-client-id
GITHUB_CLIENT_SECRET=your-production-client-secret
```

## Contributing

### Pull Request Process

1. **Fork the repository** and create your feature branch
2. **Make your changes** following the coding standards
3. **Add tests** for new functionality
4. **Update documentation** if needed
5. **Ensure all tests pass**:
   ```bash
   pnpm test
   pnpm lint
   pnpm type-check
   pnpm build
   ```
6. **Submit a pull request** with a clear description

### Pull Request Template

```markdown
## Description
Brief description of the changes

## Type of Change
- [ ] Bug fix (non-breaking change which fixes an issue)
- [ ] New feature (non-breaking change which adds functionality)
- [ ] Breaking change (fix or feature that would cause existing functionality to not work as expected)
- [ ] Documentation update

## Testing
- [ ] Tests pass locally
- [ ] Added tests for new functionality
- [ ] Manual testing completed

## Checklist
- [ ] Code follows the style guidelines
- [ ] Self-review of code completed
- [ ] Documentation updated
- [ ] No new warnings or errors
```

### Code Review Guidelines

#### For Authors
- Keep PRs focused and small
- Write clear commit messages
- Add comprehensive tests
- Update documentation
- Respond to feedback promptly

#### For Reviewers
- Review for correctness, performance, and maintainability
- Check test coverage
- Verify documentation updates
- Test locally if needed
- Provide constructive feedback

## Troubleshooting

### Common Issues

#### pnpm Installation Issues

```bash
# Clear pnpm cache
pnpm store prune

# Delete node_modules and reinstall
rm -rf node_modules packages/*/node_modules apps/*/node_modules
pnpm install
```

#### TypeScript Errors

```bash
# Check for type errors across all packages
pnpm type-check

# Restart TypeScript server in VS Code
# Command Palette -> "TypeScript: Restart TS Server"
```

#### Build Failures

```bash
# Clean build cache
pnpm clean

# Rebuild all packages
pnpm build
```

#### Test Failures

```bash
# Run tests with verbose output
pnpm test --verbose

# Run tests without cache
pnpm test --no-cache

# Update snapshots
pnpm test -u
```

### Development Environment Issues

#### Port Conflicts

```bash
# Check what's running on port 3000
lsof -i :3000

# Kill process on port 3000
kill -9 $(lsof -t -i:3000)

# Use different port
PORT=3001 pnpm dev
```

#### Memory Issues

```bash
# Increase Node.js memory limit
NODE_OPTIONS="--max-old-space-size=4096" pnpm dev
```

### Debugging

#### VS Code Debugging

```json
// .vscode/launch.json
{
  "version": "0.2.0",
  "configurations": [
    {
      "name": "Next.js Debug",
      "type": "node",
      "request": "launch",
      "program": "${workspaceFolder}/node_modules/.bin/next",
      "args": ["dev"],
      "cwd": "${workspaceFolder}/apps/editor",
      "runtimeArgs": ["--inspect"],
      "env": {
        "NODE_OPTIONS": "--inspect"
      }
    }
  ]
}
```

#### Browser DevTools

- **React DevTools**: For component debugging
- **Network Tab**: For API request debugging
- **Console**: For runtime error debugging
- **Performance Tab**: For performance profiling

### Getting Help

- **GitHub Issues**: Report bugs and request features
- **GitHub Discussions**: Ask questions and get help
- **Documentation**: Check the docs folder for detailed guides
- **Code Comments**: Inline documentation for complex logic

---

Happy coding! 🚀