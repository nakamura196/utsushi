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
    const files = data.map(item => ({
      name: item.name,
      path: item.path,
      type: item.type,
      size: item.size,
      sha: item.sha
    }))
    
    
    return NextResponse.json({
      type: 'directory',
      files
    })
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