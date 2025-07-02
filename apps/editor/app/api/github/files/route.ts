import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { Octokit } from '@octokit/rest'
import { authOptions } from '@/lib/auth'
import { GitHubTreeAPI } from '@/lib/github-tree-api'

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
  const search = searchParams.get('search') || ''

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
          content: data
        })
      }

      // Directory listing with pagination
      let files = data.map(item => ({
        name: item.name,
        path: item.path,
        type: item.type,
        size: item.size,
        sha: item.sha
      }))

      // Apply search filter if provided
      if (search) {
        files = files.filter(file => 
          file.name.toLowerCase().includes(search.toLowerCase())
        )
      }

      const totalFiles = files.length
      const totalPages = Math.ceil(totalFiles / perPage)
      const startIndex = (page - 1) * perPage
      const endIndex = startIndex + perPage

      files = files.slice(startIndex, endIndex)
      
      return NextResponse.json({
        type: 'directory',
        files,
        pagination: {
          page,
          perPage,
          totalFiles,
          totalPages,
          hasNext: page < totalPages,
          hasPrev: page > 1
        },
        method: 'contents-api'
      })
    } catch (contentsError: unknown) {
      // If we get a 403 or error about too many files, use tree API
      const error = contentsError as Error & { status?: number; message?: string }
      if (error.status === 403 || error.message?.includes('too many files')) {
        const treeAPI = new GitHubTreeAPI(session.accessToken)
        let allFiles = await treeAPI.getFiles(owner, repo, path, false)
        
        // Apply search filter if provided
        if (search) {
          allFiles = allFiles.filter(file => 
            file.name.toLowerCase().includes(search.toLowerCase())
          )
        }
        
        // Apply pagination
        const totalFiles = allFiles.length
        const totalPages = Math.ceil(totalFiles / perPage)
        const startIndex = (page - 1) * perPage
        const endIndex = startIndex + perPage
        
        const paginatedFiles = allFiles.slice(startIndex, endIndex)
        
        return NextResponse.json({
          type: 'directory',
          files: paginatedFiles,
          pagination: {
            page,
            perPage,
            totalFiles,
            totalPages,
            hasNext: page < totalPages,
            hasPrev: page > 1
          },
          method: 'tree-api'
        })
      }
      
      // Re-throw if it's not a "too many files" error
      throw contentsError
    }
  } catch (error) {
    
    const errorMessage = error instanceof Error ? error.message : 'Unknown error'
    const errorStatus = error instanceof Error && 'status' in error ? (error as Error & { status: number }).status : 500
    
    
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

export async function PUT(request: NextRequest) {
  const session = await getServerSession(authOptions)
  
  if (!session?.accessToken) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const body = await request.json()
  const { owner, repo, path, content, message, sha } = body

  if (!owner || !repo || !path || !content || !message) {
    return NextResponse.json(
      { error: 'Missing required fields' },
      { status: 400 }
    )
  }

  const octokit = new Octokit({
    auth: session.accessToken
  })

  try {
    const { data } = await octokit.repos.createOrUpdateFileContents({
      owner,
      repo,
      path,
      message,
      content: Buffer.from(content).toString('base64'),
      sha // Required for updates
    })

    return NextResponse.json({
      commit: data.commit,
      content: data.content
    })
  } catch {
    return NextResponse.json(
      { error: 'Failed to save file' },
      { status: 500 }
    )
  }
}