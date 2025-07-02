# @tei-iiif-editor/editor

The main Next.js application providing a web-based interface for editing TEI (Text Encoding Initiative) documents with IIIF (International Image Interoperability Framework) image support.

## 🚀 Features

- **TEI Document Editor**: Visual editing interface for TEI XML documents
- **IIIF Image Viewer**: High-resolution image viewing using OpenSeadragon
- **Annotorious Integration**: Create and manage image annotations
- **GitHub Authentication**: Secure OAuth integration with GitHub
- **Real-time Editing**: Instant updates to document structure
- **Drag & Drop Interface**: Reorder lines and zones with intuitive controls
- **Responsive Design**: Mobile-friendly interface built with Tailwind CSS

## 🛠 Technology Stack

- **Framework**: Next.js 15+ with App Router
- **UI Library**: React 19+ with TypeScript
- **Styling**: Tailwind CSS
- **Authentication**: NextAuth.js with GitHub provider
- **Image Viewer**: OpenSeadragon with Annotorious
- **State Management**: React hooks and context
- **Testing**: Jest with React Testing Library

## 📁 Directory Structure

```
apps/editor/
├── app/                        # Next.js App Router pages
│   ├── api/                    # API routes
│   │   ├── auth/              # NextAuth.js configuration
│   │   └── github/            # GitHub API endpoints
│   ├── globals.css            # Global styles
│   ├── layout.tsx             # Root layout component
│   └── page.tsx               # Main editor page
├── components/                 # React components
│   ├── auth/                  # Authentication components
│   ├── editor/                # Editor-specific components
│   ├── layout/                # Layout components
│   └── ui/                    # Reusable UI components
├── lib/                       # Utility libraries
│   ├── auth.ts               # Authentication configuration
│   ├── tei-parser.ts         # TEI XML parsing utilities
│   └── utils.ts              # General utilities
├── types/                     # TypeScript type definitions
├── public/                    # Static assets
└── __tests__/                # Test files
```

## ⚡ Getting Started

### Prerequisites

- Node.js 18+
- pnpm 9.15.2+
- GitHub OAuth App (for GitHub integration)

### Installation

1. **Install dependencies** (from monorepo root):
   ```bash
   pnpm install
   ```

2. **Set up environment variables**:
   ```bash
   cp .env.example .env.local
   ```
   
   Configure the following variables:
   ```bash
   GITHUB_CLIENT_ID=your_github_client_id
   GITHUB_CLIENT_SECRET=your_github_client_secret
   NEXTAUTH_SECRET=your_random_secret
   NEXTAUTH_URL=http://localhost:3000
   ```

3. **Start the development server**:
   ```bash
   pnpm dev
   ```

4. **Open the application**:
   Navigate to `http://localhost:3000`

## 📖 Usage Guide

### Loading TEI Documents

#### From Local File
1. Click the "Upload TEI File" button
2. Select a TEI XML file from your computer
3. The document will be parsed and displayed in the editor

#### From GitHub Repository
1. Click "Sign in with GitHub" if not already authenticated
2. Use the GitHub file browser to navigate to your repository
3. Select a TEI XML file to load it into the editor

#### From URL Parameters
Load a file directly using URL parameters:
```
http://localhost:3000?gh_owner=username&gh_repo=repository&gh_path=path/to/file.xml&page=1
```

### Working with Images

The editor supports IIIF-compatible images:

1. **IIIF Image URLs**: The editor automatically detects and loads IIIF images
2. **Image Navigation**: Use the OpenSeadragon controls to zoom and pan
3. **Page Navigation**: Use the pagination controls to switch between document pages

### Creating Annotations

#### Visual Zones
1. Click the "Enable Drawing" button
2. Draw rectangles on the image to create zones
3. Zones are automatically assigned IDs and linked to the TEI structure

#### Text Lines
1. Click the "Add New Line" button to create text lines
2. Edit line content by clicking on any line
3. Set the `corresp` attribute to link lines with visual zones
4. Drag and drop lines to reorder them

### Editing TEI Content

#### Line Editing
- **Click to Edit**: Click any line to enter edit mode
- **Rich Attributes**: Edit line attributes like `type`, `subtype`, and `n`
- **Text Content**: Modify the actual text content of lines
- **Save Changes**: Press Enter or click outside to save

#### Zone Management
- **Delete Zones**: Click the delete button on selected zones
- **Resize Zones**: Drag the corners of zones to resize them
- **Move Zones**: Drag zones to reposition them on the image

### Saving Documents

#### Download as XML
1. Click the "Save TEI" button
2. The TEI document will be downloaded as an XML file

#### Save to GitHub
1. Ensure you're authenticated with GitHub
2. Click "Save to GitHub"
3. The file will be committed to the connected repository

## 🧪 Testing

### Running Tests

```bash
# Run all tests
pnpm test

# Run tests in watch mode
pnpm test:watch

# Run tests with coverage
pnpm test:coverage
```

### Test Structure

```
__tests__/
├── components/                 # Component tests
├── lib/                       # Utility function tests
├── pages/                     # Page component tests
└── setup.js                  # Test configuration
```

## ⚙️ Configuration

### Environment Variables

| Variable | Description | Required |
|----------|-------------|----------|
| `GITHUB_CLIENT_ID` | GitHub OAuth App Client ID | Yes (for GitHub integration) |
| `GITHUB_CLIENT_SECRET` | GitHub OAuth App Client Secret | Yes (for GitHub integration) |
| `NEXTAUTH_SECRET` | Random secret for NextAuth.js | Yes |
| `NEXTAUTH_URL` | Base URL of the application | Yes |

### Next.js Configuration

The application is configured with:

- **TypeScript**: Strict mode enabled
- **ESLint**: Next.js recommended configuration
- **Tailwind CSS**: JIT mode with custom configuration
- **PostCSS**: For CSS processing

## 🔧 API Endpoints

### Authentication
- `GET /api/auth/[...nextauth]` - NextAuth.js authentication endpoints

### GitHub Integration
- `GET /api/github/files` - List files in a GitHub repository
- `GET /api/github/repos` - List user repositories
- `POST /api/github/save` - Save file to GitHub repository

## 🎨 Styling

The application uses Tailwind CSS with a custom configuration:

### Color Scheme
- **Primary**: Blue tones for main interface elements
- **Secondary**: Gray tones for text and borders
- **Accent**: Yellow/Orange for highlights and annotations
- **Status**: Green for success, Red for errors

### Responsive Design
- **Mobile First**: Designed for mobile devices with progressive enhancement
- **Breakpoints**: Standard Tailwind breakpoints (sm, md, lg, xl, 2xl)
- **Touch Friendly**: Large touch targets and gesture support

## 🔍 Development Guidelines

### Component Structure
```typescript
// Component template
interface ComponentProps {
  // Props interface
}

export function Component({ prop }: ComponentProps) {
  // Component implementation
  return <div>Component content</div>
}
```

### State Management
- **Local State**: Use `useState` for component-specific state
- **Shared State**: Pass props or use React Context for shared state
- **Server State**: Use Next.js API routes and SWR/React Query for server data

### Error Handling
- **Client Errors**: Use error boundaries and user-friendly error messages
- **API Errors**: Implement proper error responses and status codes
- **Validation**: Validate user input on both client and server

## 🚀 Deployment

### Build for Production

```bash
pnpm build
```

### Environment Setup

1. Configure environment variables for your deployment platform
2. Ensure GitHub OAuth app is configured with production URLs
3. Set up proper CORS and security headers

### Deployment Platforms

The application can be deployed to:
- **Vercel** (recommended for Next.js apps)
- **Netlify**
- **Railway**
- **Docker** containers
- **Traditional hosting** with Node.js support

## 🤝 Contributing

1. Follow the established code style and patterns
2. Add tests for new features
3. Update documentation for API changes
4. Use conventional commit messages
5. Ensure all tests pass before submitting PRs

## 📚 Additional Resources

- [Next.js Documentation](https://nextjs.org/docs)
- [React Documentation](https://react.dev)
- [Tailwind CSS Documentation](https://tailwindcss.com/docs)
- [NextAuth.js Documentation](https://next-auth.js.org)
- [TEI Guidelines](https://tei-c.org/guidelines/)
- [IIIF API Documentation](https://iiif.io/api/)