# TEI-IIIF Editor Documentation

Welcome to the comprehensive documentation for the TEI-IIIF Editor project. This documentation covers everything from getting started as a user to contributing as a developer.

## 📚 Documentation Overview

### For Users

- **[User Guide](USER_GUIDE.md)** - Complete guide to using the TEI-IIIF Editor
  - Getting started with TEI and IIIF
  - Interface overview and navigation
  - Working with documents and annotations
  - GitHub integration
  - Troubleshooting and FAQ

### For Developers

- **[Development Guide](DEVELOPMENT.md)** - Comprehensive development documentation
  - Setting up the development environment
  - Project structure and architecture
  - Coding standards and best practices
  - Testing strategies
  - Building and deployment

- **[API Documentation](API.md)** - Complete API reference
  - REST endpoints
  - Authentication
  - Data schemas
  - Error handling
  - SDK usage examples

### Package Documentation

Each package in the monorepo has its own detailed documentation:

- **[Main Application](../apps/editor/README.md)** - Next.js editor application
- **[Shared Types](../packages/shared-types/README.md)** - Common TypeScript types
- **[Storage Core](../packages/storage-core/README.md)** - Storage abstraction layer
- **[Storage GitHub](../packages/storage-github/README.md)** - GitHub storage provider

## 🚀 Quick Start

### For Users

1. **Access the Editor**: Navigate to the TEI-IIIF Editor in your browser
2. **Load a Document**: Upload a TEI file or connect to GitHub
3. **Start Editing**: Create annotations and edit text
4. **Save Your Work**: Export or save back to GitHub

👉 **[Full User Guide](USER_GUIDE.md)**

### For Developers

1. **Clone the Repository**: `git clone <repository-url>`
2. **Install Dependencies**: `pnpm install`
3. **Start Development**: `pnpm dev`
4. **Read the Docs**: Check the development guide for details

👉 **[Full Development Guide](DEVELOPMENT.md)**

## 🏗 Architecture Overview

The TEI-IIIF Editor is built as a modern monorepo with the following architecture:

```
┌─────────────────────────────────────────────────────┐
│                   Frontend (Next.js)               │
│  ┌─────────────────┐  ┌─────────────────────────┐  │
│  │  Image Viewer   │  │    Text Editor          │  │
│  │  (OpenSeadragon │  │    (React Components)   │  │
│  │   + Annotorious) │  │                         │  │
│  └─────────────────┘  └─────────────────────────┘  │
├─────────────────────────────────────────────────────┤
│                   API Layer                        │
│  ┌─────────────────┐  ┌─────────────────────────┐  │
│  │   NextAuth.js   │  │   GitHub Integration    │  │
│  │  (Auth Provider) │  │    (REST API)          │  │
│  └─────────────────┘  └─────────────────────────┘  │
├─────────────────────────────────────────────────────┤
│                Storage Layer                       │
│  ┌─────────────────┐  ┌─────────────────────────┐  │
│  │  Storage Core   │  │   Storage Providers     │  │
│  │  (Abstraction)  │  │   (GitHub, Local, etc.) │  │
│  └─────────────────┘  └─────────────────────────┘  │
├─────────────────────────────────────────────────────┤
│                Type System                         │
│  ┌─────────────────────────────────────────────────┐  │
│  │           Shared Types Package              │  │
│  │     (TEI, Storage, Auth interfaces)         │  │
│  └─────────────────────────────────────────────────┘  │
└─────────────────────────────────────────────────────┘
```

### Key Technologies

- **Frontend**: Next.js 15, React 19, TypeScript, Tailwind CSS
- **Image Handling**: OpenSeadragon, Annotorious
- **Authentication**: NextAuth.js with GitHub OAuth
- **Storage**: Pluggable providers (GitHub API, Octokit)
- **Build System**: Turborepo, pnpm workspaces
- **Testing**: Jest, React Testing Library

## 📖 Key Concepts

### TEI (Text Encoding Initiative)

TEI is a standard for the digital representation of texts. Key concepts:

- **Document Structure**: Hierarchical organization of text
- **Metadata**: Information about the text and its encoding
- **Markup**: XML elements that describe text features
- **Facsimile**: Links between text and page images

### IIIF (International Image Interoperability Framework)

IIIF enables rich image viewing experiences:

- **Image API**: Standardized way to request image tiles
- **Deep Zoom**: Progressive loading of high-resolution images
- **Annotations**: Overlays and markup on images
- **Interoperability**: Cross-platform image sharing

### Storage Providers

Pluggable storage backends:

- **GitHub Provider**: Direct repository integration
- **Local Provider**: Browser-based file handling
- **Extension Points**: Easy addition of new providers

## 🔧 Configuration

### Environment Variables

The application requires several environment variables for full functionality:

```bash
# Authentication
NEXTAUTH_SECRET=your-secret-key
NEXTAUTH_URL=http://localhost:3000

# GitHub Integration
GITHUB_CLIENT_ID=your-github-client-id
GITHUB_CLIENT_SECRET=your-github-client-secret

# Optional: GitHub Personal Access Token (for development)
GITHUB_TOKEN=your-personal-access-token
```

### Deployment Configuration

For production deployments:

```bash
# Production environment
NODE_ENV=production
NEXTAUTH_URL=https://your-domain.com

# GitHub OAuth (production credentials)
GITHUB_CLIENT_ID=prod-client-id
GITHUB_CLIENT_SECRET=prod-client-secret
```

## 🧪 Testing Strategy

The project uses a multi-layered testing approach:

### Unit Tests
- **Components**: React component testing with Jest and RTL
- **Utilities**: Pure function testing
- **Types**: TypeScript compilation testing

### Integration Tests
- **API Routes**: Next.js API testing
- **Storage Providers**: Provider interface testing
- **Authentication**: Auth flow testing

### End-to-End Tests (Planned)
- **User Workflows**: Complete user journey testing
- **Cross-browser**: Multi-browser compatibility
- **Performance**: Load and performance testing

## 🚀 Deployment Options

### Vercel (Recommended)

The easiest deployment option for Next.js applications:

1. Connect your GitHub repository to Vercel
2. Configure environment variables
3. Deploy automatically on push

### Docker

For containerized deployments:

```bash
# Build the Docker image
docker build -t tei-iiif-editor .

# Run the container
docker run -p 3000:3000 tei-iiif-editor
```

### Traditional Hosting

For hosting on traditional servers:

```bash
# Build the application
pnpm build

# Start the production server
pnpm start
```

## 📊 Performance Considerations

### Frontend Optimization

- **Code Splitting**: Automatic with Next.js App Router
- **Image Optimization**: IIIF tile-based loading
- **Caching**: Browser and CDN caching strategies
- **Bundle Size**: Tree shaking and dead code elimination

### Backend Optimization

- **API Caching**: Response caching for GitHub API
- **Rate Limiting**: Built-in GitHub API rate limit handling
- **Connection Pooling**: Efficient API connection management

## 🔒 Security

### Authentication

- **OAuth Flow**: Secure GitHub OAuth implementation
- **Token Management**: Secure token storage and refresh
- **Session Management**: NextAuth.js session handling

### Data Protection

- **HTTPS**: Required for production deployments
- **CORS**: Proper cross-origin resource sharing
- **Input Validation**: Server-side validation for all inputs

### GitHub Integration

- **Minimal Permissions**: Request only necessary repository access
- **Token Scope**: Limited scope for GitHub tokens
- **Data Isolation**: Users can only access their own repositories

## 🗺 Roadmap

### Current Version (v1.0)

- ✅ Basic TEI document editing
- ✅ IIIF image integration
- ✅ GitHub authentication and storage
- ✅ Zone and line annotation
- ✅ Responsive web interface

### Upcoming Features (v1.1)

- 🔄 Enhanced TEI validation
- 🔄 Multi-user collaboration
- 🔄 Advanced annotation tools
- 🔄 Export to multiple formats
- 🔄 Offline functionality

### Future Plans (v2.0+)

- 📋 Plugin system for extensibility
- 📋 Additional storage providers
- 📋 Mobile application
- 📋 Advanced manuscript analysis tools
- 📋 AI-powered transcription assistance

## 🤝 Contributing

We welcome contributions from the community! Here's how to get involved:

### Types of Contributions

- **Bug Reports**: Help identify and fix issues
- **Feature Requests**: Suggest new functionality
- **Code Contributions**: Submit pull requests
- **Documentation**: Improve guides and tutorials
- **Testing**: Help expand test coverage

### Getting Started

1. **Read the Guidelines**: Check the [Development Guide](DEVELOPMENT.md)
2. **Set Up Environment**: Follow the setup instructions
3. **Pick an Issue**: Choose from open GitHub issues
4. **Submit a PR**: Follow the pull request template

### Code of Conduct

We are committed to providing a welcoming and inclusive environment for all contributors. Please read our Code of Conduct for details on our community standards.

## 📞 Support

### Getting Help

- **Documentation**: Start with this documentation
- **GitHub Issues**: Report bugs and request features
- **GitHub Discussions**: Ask questions and get community help
- **Email Support**: Contact maintainers for urgent issues

### Community

- **GitHub Discussions**: Join the community conversation
- **Discord/Slack**: Real-time chat (links TBD)
- **Newsletter**: Stay updated on releases and features

## 📄 License

This project is licensed under [LICENSE_TYPE]. See the LICENSE file for details.

## 🙏 Acknowledgments

This project builds on the work of many open-source projects and standards:

- **TEI Consortium**: For the Text Encoding Initiative standards
- **IIIF Community**: For the International Image Interoperability Framework
- **Next.js Team**: For the excellent React framework
- **OpenSeadragon**: For the deep zoom image viewer
- **Annotorious**: For the image annotation library
- **GitHub**: For providing the platform and API

---

*Last updated: [DATE]*
*Version: 1.0.0*