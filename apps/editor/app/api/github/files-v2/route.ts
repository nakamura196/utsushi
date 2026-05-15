import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { Octokit } from '@octokit/rest'
import { authOptions } from '@/lib/auth'
import { tokenInvalidResponse } from '@/lib/github-api-response'
import { GitHubTreeAPI } from '@/lib/github-tree-api'

/**
 * Enhanced GitHub files API that handles large directories
 * 
 * Uses contents API for directories with <1000 files
 * Automatically switches to tree API for larger directories
 */
export async function GET(request: NextRequest) {
  const session = await getServerSession(authOptions)
  
  if (!session?.accessToken) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const searchParams = request.nextUrl.searchParams
  const owner = searchParams.get('owner')
  const repo = searchParams.get('repo')
  const path = searchParams.get('path') || ''
  const page = parseInt(searchParams.get('page') || '1')
  const perPage = parseInt(searchParams.get('perPage') || '100')
  const forceTreeApi = searchParams.get('forceTreeApi') === 'true'

  if (!owner || !repo) {
    return NextResponse.json(
      { error: 'Owner and repo are required' },
      { status: 400 }
    )
  }

  const octokit = new Octokit({
    auth: session.accessToken
  })

  try {
    // Check if we should use tree API
    if (forceTreeApi) {
      const treeAPI = new GitHubTreeAPI(session.accessToken)
      const files = await treeAPI.getFiles(owner, repo, path, false)
      
      // Apply pagination
      const totalFiles = files.length
      const totalPages = Math.ceil(totalFiles / perPage)
      const startIndex = (page - 1) * perPage
      const endIndex = startIndex + perPage
      
      const paginatedFiles = files.slice(startIndex, endIndex)
      
      return NextResponse.json({
        type: 'directory',
        files: paginatedFiles,
        method: 'tree-api',
        pagination: {
          page,
          perPage,
          totalFiles,
          totalPages,
          hasNext: page < totalPages,
          hasPrev: page > 1
        }
      })
    }

    // Try contents API first
    try {
      const { data } = await octokit.repos.getContent({
        owner,
        repo,
        path
      })

      if (!Array.isArray(data)) {
        // Single file
        return NextResponse.json({ 
          type: 'file',
          content: data,
          method: 'contents-api'
        })
      }

      // Directory listing with pagination
      const totalFiles = data.length
      const totalPages = Math.ceil(totalFiles / perPage)
      const startIndex = (page - 1) * perPage
      const endIndex = startIndex + perPage

      const files = data
        .slice(startIndex, endIndex)
        .map(item => ({
          name: item.name,
          path: item.path,
          type: item.type,
          size: item.size,
          sha: item.sha
        }))
      
      return NextResponse.json({
        type: 'directory',
        files,
        method: 'contents-api',
        pagination: {
          page,
          perPage,
          totalFiles,
          totalPages,
          hasNext: page < totalPages,
          hasPrev: page > 1
        }
      })
    } catch (contentsError: unknown) {
      // Check if error is due to too many files
      const error = contentsError as Error & { status?: number; message?: string }
      if (error.status === 403 || 
          error.message?.toLowerCase().includes('too many files') ||
          error.message?.toLowerCase().includes('this api returns blobs up to 1 mb')) {
        
        
        // Use tree API as fallback
        const treeAPI = new GitHubTreeAPI(session.accessToken)
        const files = await treeAPI.getFiles(owner, repo, path, false)
        
        // Apply pagination
        const totalFiles = files.length
        const totalPages = Math.ceil(totalFiles / perPage)
        const startIndex = (page - 1) * perPage
        const endIndex = startIndex + perPage
        
        const paginatedFiles = files.slice(startIndex, endIndex)
        
        return NextResponse.json({
          type: 'directory',
          files: paginatedFiles,
          method: 'tree-api-fallback',
          pagination: {
            page,
            perPage,
            totalFiles,
            totalPages,
            hasNext: page < totalPages,
            hasPrev: page > 1
          },
          notice: 'Directory contains too many files for contents API, using tree API instead'
        })
      }
      
      // Re-throw if it's a different error
      throw contentsError
    }
  } catch (error) {
    const reauth = tokenInvalidResponse(error)
    if (reauth) return reauth

    console.error('Error fetching files:', error)
    const errorMessage = error instanceof Error ? error.message : 'Unknown error'
    const errorStatus = error instanceof Error && 'status' in error ?
      (error as Error & { status: number }).status : 500

    return NextResponse.json(
      {
        error: 'Failed to fetch files',
        details: errorMessage,
        status: errorStatus
      },
      { status: errorStatus }
    )
  }
}

/**
 * Get file content, supporting large files via blob API
 */
export async function POST(request: NextRequest) {
  const session = await getServerSession(authOptions)
  
  if (!session?.accessToken) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const body = await request.json()
  const { owner, repo, path, sha } = body

  if (!owner || !repo || (!path && !sha)) {
    return NextResponse.json(
      { error: 'Owner, repo, and either path or sha are required' },
      { status: 400 }
    )
  }

  const octokit = new Octokit({
    auth: session.accessToken
  })

  try {
    // If SHA is provided, use blob API (supports files >1MB)
    if (sha) {
      const { data } = await octokit.git.getBlob({
        owner,
        repo,
        file_sha: sha
      })

      const content = Buffer.from(data.content, 'base64').toString('utf-8')
      
      return NextResponse.json({
        content,
        encoding: data.encoding,
        size: data.size,
        sha: data.sha,
        method: 'blob-api'
      })
    }

    // Try contents API first (includes more metadata)
    try {
      const { data } = await octokit.repos.getContent({
        owner,
        repo,
        path
      })

      if (Array.isArray(data)) {
        return NextResponse.json(
          { error: 'Path is a directory, not a file' },
          { status: 400 }
        )
      }

      // Decode base64 content
      const fileData = data as { content: string; size: number; sha: string; name: string; path: string }
      const content = Buffer.from(fileData.content, 'base64').toString('utf-8')

      return NextResponse.json({
        content,
        size: fileData.size,
        sha: fileData.sha,
        name: fileData.name,
        path: fileData.path,
        method: 'contents-api'
      })
    } catch (contentsError: unknown) {
      // If file is too large, we need the SHA to use blob API
      const error = contentsError as Error & { status?: number; message?: string }
      if (error.status === 403 && 
          error.message?.toLowerCase().includes('too large')) {
        
        // Get file info using tree API to get SHA
        const treeAPI = new GitHubTreeAPI(session.accessToken)
        const dirPath = path.split('/').slice(0, -1).join('/')
        const fileName = path.split('/').pop()
        
        const files = await treeAPI.getFiles(owner, repo, dirPath, false)
        const file = files.find(f => f.name === fileName)
        
        if (!file) {
          throw new Error('File not found')
        }
        
        // Use blob API with the SHA
        const content = await treeAPI.getFileContent(owner, repo, file.sha)
        
        return NextResponse.json({
          content,
          sha: file.sha,
          name: fileName,
          path,
          method: 'blob-api-fallback',
          notice: 'File too large for contents API, used blob API instead'
        })
      }
      
      throw contentsError
    }
  } catch (error) {
    const reauth = tokenInvalidResponse(error)
    if (reauth) return reauth

    console.error('Error fetching file content:', error)
    const errorMessage = error instanceof Error ? error.message : 'Unknown error'

    return NextResponse.json(
      {
        error: 'Failed to fetch file content',
        details: errorMessage
      },
      { status: 500 }
    )
  }
}