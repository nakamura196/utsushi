# TEI-IIIF Editor

A modern, web-based editor for TEI (Text Encoding Initiative) documents with IIIF (International Image Interoperability Framework) image support. This monorepo contains a Next.js application and supporting packages for editing and managing TEI documents with visual annotations.

## 🚀 Features

- **TEI Document Editing**: Full support for TEI XML document structure
- **IIIF Image Integration**: View and annotate high-resolution images using IIIF standards
- **Visual Annotation**: Create and manage zones and lines with drag-and-drop interface
- **GitHub Integration**: Direct integration with GitHub repositories for file management
- **Responsive Design**: Modern, mobile-friendly interface built with React and Tailwind CSS
- **Type Safety**: Full TypeScript support across all packages

## 📁 Project Structure

This monorepo is organized using Turborepo and contains the following packages:

```
├── apps/
│   └── editor/                 # Main Next.js application
├── packages/
│   ├── shared-types/          # Common TypeScript types
│   ├── storage-core/          # Core storage abstraction layer
│   └── storage-github/        # GitHub storage provider implementation
└── docs/                      # Additional documentation
```

## 🛠 Prerequisites

- **Node.js**: Version 18 or higher
- **pnpm**: Version 9.15.2 or higher (specified in package.json)
- **Git**: For version control and GitHub integration

## ⚡ Quick Start

1. **Clone the repository**:
   ```bash
   git clone <repository-url>
   cd tei-iiif-editor-monorepo
   ```

2. **Install dependencies**:
   ```bash
   pnpm install
   ```

3. **Start development servers**:
   ```bash
   pnpm dev
   ```

4. **Open the editor**:
   Navigate to `http://localhost:3000` in your browser

## 🔧 Available Scripts

- `pnpm dev` - Start all development servers
- `pnpm build` - Build all packages and applications
- `pnpm test` - Run tests across all packages
- `pnpm lint` - Lint all packages
- `pnpm type-check` - Run TypeScript type checking

## 📦 Packages

### [@tei-iiif-editor/editor](./apps/editor/README.md)
The main Next.js application providing the web interface for TEI document editing.

### [@tei-iiif-editor/shared-types](./packages/shared-types/README.md)
Common TypeScript type definitions used across all packages.

### [@tei-iiif-editor/storage-core](./packages/storage-core/README.md)
Core storage abstraction layer providing a unified interface for different storage providers.

### [@tei-iiif-editor/storage-github](./packages/storage-github/README.md)
GitHub storage provider implementation for managing files in GitHub repositories.

## 🔗 GitHub Integration

The editor supports direct integration with GitHub repositories:

1. **Authentication**: Uses GitHub OAuth for secure access
2. **File Management**: Read, write, and manage TEI files directly in repositories
3. **Version Control**: Automatic commit messages for file changes
4. **Collaboration**: Multiple users can work on the same repository

### Setup GitHub Integration

1. Create a GitHub OAuth App in your GitHub settings
2. Set the following environment variables:
   ```bash
   GITHUB_CLIENT_ID=your_client_id
   GITHUB_CLIENT_SECRET=your_client_secret
   NEXTAUTH_SECRET=your_nextauth_secret
   NEXTAUTH_URL=http://localhost:3000
   ```

## 📖 Usage

### Loading TEI Documents

1. **From File**: Upload a local TEI XML file using the file input
2. **From GitHub**: Connect to a GitHub repository and select a TEI file
3. **From URL**: Load a TEI file from a GitHub repository using URL parameters

### Working with Annotations

1. **Create Zones**: Click the "Enable Drawing" button and draw rectangles on the image
2. **Edit Lines**: Click on lines in the text panel to edit their content
3. **Reorder Lines**: Drag and drop lines to change their order
4. **Link Zones and Lines**: Associate visual zones with text lines using the `corresp` attribute

### Saving Changes

- **Download**: Save the TEI document as a local XML file
- **GitHub**: Save directly to the connected GitHub repository

## 🧪 Testing

Run tests for all packages:

```bash
pnpm test
```

Run tests with coverage:

```bash
pnpm test:coverage
```

## 🔍 Development

### Adding New Storage Providers

1. Create a new package in `packages/`
2. Implement the `StorageProvider` interface from `@tei-iiif-editor/shared-types`
3. Extend `BaseStorageProvider` from `@tei-iiif-editor/storage-core`
4. Register the provider in the main application

### Code Style

- **TypeScript**: Strict mode enabled
- **ESLint**: Standard Next.js configuration
- **Prettier**: Automatic code formatting
- **Tailwind CSS**: Utility-first CSS framework

## 🤝 Contributing

1. Fork the repository
2. Create a feature branch: `git checkout -b feature-name`
3. Make your changes and add tests
4. Run the test suite: `pnpm test`
5. Submit a pull request

## 📄 License

[Add your license information here]

## 🆘 Support

- **Documentation**: Check the `/docs` folder for detailed guides
- **Changelog**: See [CHANGELOG.md](CHANGELOG.md) for recent changes with demo GIFs
- **Issues**: Report bugs and feature requests on GitHub
- **Discussions**: Use GitHub Discussions for questions and community support

## 🔮 Roadmap

- [ ] Support for additional image formats beyond IIIF
- [ ] Advanced TEI validation and schema support
- [ ] Collaborative editing features
- [ ] Plugin system for custom functionality
- [ ] Additional storage providers (Dropbox, Google Drive, etc.)
- [ ] Export to various formats (PDF, HTML, etc.)

---

Built with ❤️ using Next.js, React, TypeScript, and modern web technologies.