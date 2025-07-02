# GitHub Tree API Guide for Large Directories

## Overview

When working with GitHub repositories containing directories with more than 1,000 files, you need to use the GitHub Tree API instead of the Contents API. This guide explains the differences and provides practical implementation examples.

## API Limits Comparison

### Contents API (`/repos/:owner/:repo/contents/:path`)
- **File limit**: 1,000 files per directory
- **File size limit**: 1 MB (returns base64-encoded content)
- **Recursive**: No (only returns immediate directory contents)
- **Best for**: Small to medium directories, getting file metadata with content

### Tree API (`/repos/:owner/:repo/git/trees/:tree_sha`)
- **File limit**: 100,000 entries
- **Size limit**: 7 MB when using recursive mode
- **Recursive**: Yes (optional)
- **Best for**: Large directories, getting complete repository structure

### Blob API (`/repos/:owner/:repo/git/blobs/:file_sha`)
- **File size limit**: 100 MB
- **Best for**: Retrieving content of large files (>1 MB)

## Implementation Strategy

### 1. Automatic Fallback Approach

Try the Contents API first, then automatically fall back to the Tree API if it fails:

```typescript
try {
  // Try Contents API first
  const { data } = await octokit.repos.getContent({ owner, repo, path })
  // Process data...
} catch (error) {
  if (error.status === 403 || error.message?.includes('too many files')) {
    // Fall back to Tree API
    const files = await treeAPI.getFiles(owner, repo, path)
    // Process files...
  }
}
```

### 2. Direct Tree API Usage

For known large directories, use the Tree API directly:

```typescript
// Get the latest commit SHA
const { data: refData } = await octokit.git.getRef({
  owner,
  repo,
  ref: `heads/${defaultBranch}`
})

// Get the tree
const { data: treeData } = await octokit.git.getTree({
  owner,
  repo,
  tree_sha: commitData.tree.sha,
  recursive: '1' // Optional: get all nested files
})
```

### 3. Handling Truncated Responses

If the tree response is truncated (more than 100,000 entries or >7MB):

```typescript
if (treeData.truncated) {
  // Fetch subdirectories individually
  // Don't use recursive mode
  const { data: subTree } = await octokit.git.getTree({
    owner,
    repo,
    tree_sha: subTreeSha,
    recursive: undefined // Non-recursive
  })
}
```

## Key Implementation Files

1. **`/apps/editor/lib/github-tree-api.ts`**
   - `GitHubTreeAPI` class with methods for tree operations
   - Automatic fallback logic
   - Support for large file content via Blob API

2. **`/apps/editor/app/api/github/files-v2/route.ts`**
   - Enhanced API route supporting both Contents and Tree APIs
   - Automatic switching based on directory size
   - Support for large file content retrieval

3. **`/apps/editor/lib/github-client-example.ts`**
   - Client-side implementation examples
   - React hooks for file exploration
   - Pagination support for large directories

## Best Practices

1. **Start with Contents API**: It's simpler and provides more metadata
2. **Handle errors gracefully**: Detect "too many files" errors and switch to Tree API
3. **Use pagination**: Even with Tree API, paginate results for better performance
4. **Cache tree SHAs**: Tree SHAs don't change if content hasn't changed
5. **Minimize recursive usage**: Only use recursive mode when necessary (it has a 7MB limit)

## Common Pitfalls

1. **Type differences**: Contents API uses `type: 'file'/'dir'`, Tree API uses `type: 'blob'/'tree'`
2. **Path handling**: Tree API returns full paths, Contents API returns relative paths
3. **Authentication**: Both APIs require the same authentication scopes
4. **Rate limiting**: Tree API calls count against your rate limit just like Contents API

## Example: Complete Implementation

```typescript
// Fetch files from a potentially large directory
const response = await fetch(`/api/github/files-v2?owner=${owner}&repo=${repo}&path=${path}`)
const data = await response.json()

if (data.method === 'tree-api-fallback') {
  console.log('Directory was too large, used Tree API')
}

// Handle pagination for large results
if (data.pagination.hasNext) {
  const nextPage = await fetch(`/api/github/files-v2?owner=${owner}&repo=${repo}&path=${path}&page=2`)
}
```

## Performance Considerations

- Tree API is generally faster for large directories
- Contents API includes file metadata (like download URLs) that Tree API doesn't
- For files >1MB, you must use the Blob API regardless of which listing API you use
- Consider implementing client-side caching for tree structures

## Conclusion

By implementing a hybrid approach that uses Contents API by default and falls back to Tree API for large directories, you can handle repositories of any size efficiently. The provided implementation handles directories with up to 100,000 files and individual files up to 100MB.