# TEI-IIIF Editor User Guide

Welcome to the TEI-IIIF Editor! This comprehensive guide will help you get started with editing TEI (Text Encoding Initiative) documents with IIIF (International Image Interoperability Framework) image support.

## Table of Contents

- [Getting Started](#getting-started)
- [Interface Overview](#interface-overview)
- [Working with Documents](#working-with-documents)
- [Image Annotation](#image-annotation)
- [Text Editing](#text-editing)
- [GitHub Integration](#github-integration)
- [Advanced Features](#advanced-features)
- [Troubleshooting](#troubleshooting)
- [FAQ](#faq)

## Getting Started

### What is TEI?

TEI (Text Encoding Initiative) is a standard for encoding texts in digital form, particularly in the humanities. It uses XML markup to describe the structure and content of texts, making them machine-readable and searchable.

### What is IIIF?

IIIF (International Image Interoperability Framework) is a set of standards for delivering high-quality, attributed, interoperable images over the web. It allows for zooming, panning, and annotation of high-resolution images.

### Accessing the Editor

1. Navigate to the TEI-IIIF Editor in your web browser
2. You'll see the main interface with options to load documents
3. For GitHub integration, sign in with your GitHub account

## Interface Overview

### Main Layout

The editor interface consists of several main areas:

```
┌─────────────────────────────────────────────────────────────┐
│                        Header                               │
│  [Logo] [File Upload] [GitHub] [User Menu]                │
├─────────────────────────────────────────────────────────────┤
│                                                             │
│  ┌─────────────────────┐  ┌─────────────────────────────┐  │
│  │                     │  │                             │  │
│  │   Image Viewer      │  │      Text Editor            │  │
│  │   (OpenSeadragon)   │  │                             │  │
│  │                     │  │  • Page Navigation          │  │
│  │  • Zoom Controls    │  │  • Zone List                │  │
│  │  • Drawing Tools    │  │  • Line Editor              │  │
│  │  • Annotations      │  │  • Metadata                 │  │
│  │                     │  │                             │  │
│  └─────────────────────┘  └─────────────────────────────┘  │
│                                                             │
├─────────────────────────────────────────────────────────────┤
│                        Footer                              │
│  [Save] [Export] [Settings] [Help]                        │
└─────────────────────────────────────────────────────────────┘
```

### Header Controls

- **File Upload**: Load TEI files from your computer
- **GitHub Integration**: Connect to GitHub repositories
- **User Menu**: Sign in/out and profile options

### Image Viewer (Left Panel)

- **Zoom Controls**: Zoom in/out and fit to screen
- **Navigation**: Pan around the image
- **Drawing Tools**: Create annotation zones
- **Minimap**: Navigate large images quickly

### Text Editor (Right Panel)

- **Page Navigation**: Switch between document pages
- **Zone Management**: View and edit annotation zones
- **Line Editor**: Edit text lines and their properties
- **Metadata**: View and edit document metadata

## Working with Documents

### Loading Documents

#### From Local File

1. Click the **"Upload TEI File"** button in the header
2. Select a TEI XML file from your computer
3. The document will be parsed and displayed automatically
4. If the TEI includes IIIF image URLs, they will load in the image viewer

#### From GitHub Repository

1. Click **"Sign in with GitHub"** if not already authenticated
2. Click the **GitHub** button to browse repositories
3. Navigate to your repository and select a TEI file
4. The file will be loaded and displayed in the editor

#### From URL

You can also load documents directly via URL parameters:
```
https://editor-url.com?gh_owner=username&gh_repo=repository&gh_path=path/to/file.xml&page=1
```

### Document Structure

TEI documents in the editor are organized as:

- **Document**: The entire TEI file
- **Pages**: Individual surfaces (usually corresponding to manuscript pages)
- **Zones**: Rectangular areas on images marking text regions
- **Lines**: Individual lines of text, often linked to zones

### Navigation

#### Page Navigation

- Use the **Previous/Next** buttons to navigate between pages
- The page number is displayed and can be clicked to jump to specific pages
- URL automatically updates to reflect the current page

#### Zoom and Pan

- **Mouse Wheel**: Zoom in/out
- **Click and Drag**: Pan around the image
- **Double Click**: Zoom to fit
- **Navigator**: Use the minimap for quick navigation

## Image Annotation

### Creating Zones

Zones are rectangular areas that mark regions of interest on the image:

1. Click the **"Enable Drawing"** button
2. Click and drag on the image to create a rectangle
3. The zone will be automatically assigned an ID (e.g., "zone-1")
4. The zone appears in the zone list on the right panel

### Editing Zones

#### Resizing Zones
- Click on a zone to select it
- Drag the corner handles to resize
- Changes are automatically saved

#### Moving Zones
- Click and drag the zone to move it
- Use keyboard arrows for fine adjustments

#### Deleting Zones
- Select a zone by clicking on it
- Click the **"Delete"** button or press the Delete key
- Confirm the deletion when prompted

### Zone Properties

Each zone has the following properties:
- **ID**: Unique identifier (automatically generated)
- **Coordinates**: Upper-left (ulx, uly) and lower-right (lrx, lry)
- **Linked Lines**: Text lines associated with this zone

## Text Editing

### Working with Lines

Text lines represent individual lines of text in the document:

#### Adding New Lines

1. Click the **"Add New Line"** button
2. A new line will be created with default properties
3. Edit the line content and properties as needed

#### Editing Line Content

1. Click on any line in the text panel
2. The line editor will open with editable fields:
   - **Text**: The actual text content
   - **Line Number (n)**: Sequential line number
   - **Type**: Line type (e.g., "text", "heading", "rubric")
   - **Subtype**: Additional classification
   - **Corresp**: Reference to associated zone (e.g., "#zone-1")

#### Line Properties

- **n**: Line number or identifier
- **type**: Type of line (text, heading, rubric, etc.)
- **subtype**: Additional subclassification
- **corresp**: Correspondence to image zones
- **text**: The actual text content

#### Reordering Lines

1. Click and hold the drag handle (⋮⋮) next to a line
2. Drag the line to its new position
3. Drop to reorder
4. Line numbers will be automatically updated if needed

### Linking Zones and Lines

To associate text lines with image zones:

1. Select a line in the text editor
2. Set the **corresp** field to reference a zone (e.g., "#zone-1")
3. The association will be visually indicated in both panels

### Text Formatting

The editor supports basic TEI markup within text lines:
- **Emphasis**: `<hi rend="italic">text</hi>`
- **Abbreviations**: `<abbr>text</abbr>`
- **Expansions**: `<expan>text</expan>`
- **Deletions**: `<del>text</del>`
- **Additions**: `<add>text</add>`

## GitHub Integration

### Setting Up GitHub Integration

1. Ensure you have a GitHub account
2. Click **"Sign in with GitHub"** in the header
3. Authorize the application to access your repositories
4. You can now load and save files directly to GitHub

### Loading from GitHub

1. After signing in, click the **GitHub** button
2. Browse your repositories and select a TEI file
3. The file will be loaded into the editor
4. The GitHub file information is stored in the URL

### Saving to GitHub

#### Automatic Saving
When working with a GitHub file:
1. Make your changes in the editor
2. Click **"Save to GitHub"**
3. A commit will be created with an automatic message
4. Changes are immediately available in your repository

#### Manual Commits
For more control over commits:
1. Make changes as needed
2. Use GitHub's web interface or command line tools
3. Commit with custom messages and descriptions

### Working on a Branch

By default the editor reads and writes the repository's default branch (usually `main`).
To work on another branch, choose it in either way:

- In the GitHub view, pick it from the **Branch** selector above the file list
- Add `branch=<name>` to the URL (for example `/en/github?owner=…&repo=…&branch=test`)

While a branch is selected, a yellow badge with its name appears in the editor header.
No badge means you are on the default branch.

Where saves go while a branch is selected:

- Saving the open file, and saving or adding pages in the book view: the selected branch
- "Save to GitHub" into another path of the same repository: the selected branch
- "Create new file" in the same repository: the selected branch
- Saving or creating in a different repository: that repository's default branch

Changes saved to a branch reach the default branch only when the branch is merged.

### Repository Organization

Organize your TEI files in GitHub:
```
my-tei-repository/
├── manuscripts/
│   ├── medieval/
│   │   ├── text1.xml
│   │   └── text2.xml
│   └── modern/
│       └── text3.xml
├── images/
│   └── iiif-manifests/
└── README.md
```

## Advanced Features

### Keyboard Shortcuts

| Action | Shortcut |
|--------|----------|
| Zoom In | `+` or `=` |
| Zoom Out | `-` |
| Fit to Screen | `0` |
| Next Page | `→` or `Page Down` |
| Previous Page | `←` or `Page Up` |
| Delete Selected Zone | `Delete` |
| Save Document | `Ctrl+S` (prompts for save option) |
| Toggle Drawing Mode | `D` |

### Batch Operations

#### Multiple Line Editing
1. Select multiple lines using Ctrl+Click
2. Edit common properties simultaneously
3. Changes apply to all selected lines

#### Zone Batch Selection
1. Hold Shift and click zones to select multiple
2. Apply common operations to all selected zones
3. Use for consistent sizing or deletion

### Import/Export Options

#### Export Formats
- **TEI XML**: Standard TEI format with all annotations
- **Plain XML**: Basic XML structure
- **JSON**: Document structure in JSON format

#### Import Sources
- **Local Files**: Upload from your computer
- **GitHub**: Direct repository integration
- **URLs**: Load from web URLs
- **Paste**: Paste XML content directly

### Custom Metadata

Add custom metadata to your documents:

1. Click on the **Metadata** section
2. Edit existing fields:
   - **Title**: Document title
   - **Author**: Document author
   - **Date**: Creation or publication date
3. Add custom fields as needed

### IIIF Integration

#### IIIF Image URLs
The editor automatically detects IIIF URLs:
- Full image URLs ending in `/full/full/0/default.jpg`
- IIIF manifest URLs
- Info.json URLs

#### Image Quality
- Automatically loads appropriate resolution for zoom level
- Supports deep zoom for very large images
- Caches tiles for smooth navigation

## Troubleshooting

### Common Issues

#### Document Won't Load

**Problem**: TEI file fails to load or parse
**Solutions**:
- Check that the file is valid XML
- Ensure TEI namespace is correctly declared
- Verify file encoding (should be UTF-8)
- Check browser console for specific errors

#### Images Don't Display

**Problem**: IIIF images not loading
**Solutions**:
- Verify IIIF URL is correct and accessible
- Check that images support CORS
- Try accessing the image URL directly in browser
- Ensure IIIF server is online

#### GitHub Connection Issues

**Problem**: Can't connect to GitHub or repositories
**Solutions**:
- Re-authenticate with GitHub
- Check repository permissions
- Verify repository exists and is accessible
- Clear browser cache and cookies

#### Annotations Not Saving

**Problem**: Zone or line changes not persisting
**Solutions**:
- Ensure you're signed in to GitHub (if using GitHub files)
- Check that you have write permissions to the repository
- Verify internet connection
- Try refreshing the page and reloading the document

### Performance Issues

#### Slow Loading
- Large TEI files may take time to parse
- High-resolution images require time to load
- Check internet connection speed

#### Memory Usage
- Close other browser tabs if experiencing slowness
- Refresh the page to clear memory
- Consider breaking large documents into smaller files

### Browser Compatibility

**Supported Browsers**:
- Chrome 90+
- Firefox 88+
- Safari 14+
- Edge 90+

**Known Issues**:
- Internet Explorer is not supported
- Some features may be limited on mobile browsers

## FAQ

### General Questions

**Q: What file formats are supported?**
A: The editor supports TEI XML files. Images should be IIIF-compatible URLs.

**Q: Can I work offline?**
A: Limited offline functionality is available, but GitHub integration requires internet connection.

**Q: Is my data secure?**
A: GitHub integration uses OAuth for secure authentication. Files are stored in your GitHub repositories under your control.

### TEI-Specific Questions

**Q: How do I handle complex TEI structures?**
A: The editor focuses on surface-level annotation. Complex TEI structures may need manual XML editing.

**Q: Can I validate my TEI against a schema?**
A: Current version provides basic validation. Full schema validation is planned for future releases.

**Q: How do I handle special characters?**
A: Use standard Unicode characters. The editor preserves all UTF-8 characters.

### GitHub Questions

**Q: Can I work with private repositories?**
A: Yes, if you have access permissions to the repository.

**Q: What happens if multiple people edit the same file?**
A: GitHub's standard merge conflict resolution applies. We recommend coordinating edits to avoid conflicts.

**Q: Can I work with organization repositories?**
A: Yes, if you have the necessary permissions within the organization.

### Technical Questions

**Q: How are annotations stored?**
A: Annotations are stored as TEI zones and lines within the XML structure.

**Q: Can I customize the interface?**
A: Limited customization is available. More options are planned for future releases.

**Q: Is there an API for automation?**
A: Yes, see the API documentation for programmatic access options.

## Getting Help

### Support Resources

- **Documentation**: Comprehensive guides in the `/docs` folder
- **GitHub Issues**: Report bugs and request features
- **Community Forum**: Ask questions and share experiences
- **Video Tutorials**: Step-by-step visual guides (coming soon)

### Contact Information

- **Technical Support**: Create an issue on GitHub
- **Feature Requests**: Use GitHub Discussions
- **General Questions**: Check the FAQ or community forum

### Contributing

We welcome contributions from the community:
- **Bug Reports**: Help us improve by reporting issues
- **Feature Suggestions**: Tell us what you'd like to see
- **Code Contributions**: Submit pull requests for improvements
- **Documentation**: Help improve guides and tutorials

---

Happy editing! 📚✨