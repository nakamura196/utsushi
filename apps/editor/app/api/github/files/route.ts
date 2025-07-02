import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { Octokit } from '@octokit/rest'
import { authOptions } from '@/lib/auth'

export async function GET(request: NextRequest) {
  const session = await getServerSession(authOptions)
  
  if (!session?.accessToken) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const searchParams = request.nextUrl.searchParams
  const owner = searchParams.get('owner')
  const repo = searchParams.get('repo')
  const path = searchParams.get('path') || ''

  if (!owner || !repo) {
    return NextResponse.json(
      { error: 'Owner and repo are required' },
      { status: 400 }
    )
  }

  // Validate owner and repo parameters to prevent injection attacks
  const validGitHubName = /^[a-zA-Z0-9._-]+$/
  if (!validGitHubName.test(owner) || !validGitHubName.test(repo)) {
    return NextResponse.json(
      { error: 'Invalid owner or repository name' },
      { status: 400 }
    )
  }

  // Validate path to prevent directory traversal attacks
  if (path.includes('..') || path.includes('//') || path.startsWith('/')) {
    return NextResponse.json(
      { error: 'Invalid path parameter' },
      { status: 400 }
    )
  }

  const octokit = new Octokit({
    auth: session.accessToken
  })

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

    // Directory listing
    return NextResponse.json({
      type: 'directory',
      files: data.map(item => ({
        name: item.name,
        path: item.path,
        type: item.type,
        size: item.size,
        sha: item.sha
      }))
    })
  } catch (error) {
    console.error('Error fetching files:', error)
    return NextResponse.json(
      { error: 'Failed to fetch files' },
      { status: 500 }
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

  // Validate owner and repo parameters to prevent injection attacks
  const validGitHubName = /^[a-zA-Z0-9._-]+$/
  if (!validGitHubName.test(owner) || !validGitHubName.test(repo)) {
    return NextResponse.json(
      { error: 'Invalid owner or repository name' },
      { status: 400 }
    )
  }

  // Validate path to prevent directory traversal attacks
  if (path.includes('..') || path.includes('//') || path.startsWith('/')) {
    return NextResponse.json(
      { error: 'Invalid path parameter' },
      { status: 400 }
    )
  }

  // Validate content size to prevent excessively large uploads
  if (content.length > 50 * 1024 * 1024) { // 50MB limit
    return NextResponse.json(
      { error: 'File content too large' },
      { status: 413 }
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
  } catch (error) {
    console.error('Error saving file:', error)
    return NextResponse.json(
      { error: 'Failed to save file' },
      { status: 500 }
    )
  }
}