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
  const query = searchParams.get('q') || ''
  const extension = searchParams.get('extension') || 'xml'

  if (!owner || !repo || !query) {
    return NextResponse.json(
      { error: 'Owner, repo, and query are required' },
      { status: 400 }
    )
  }

  const octokit = new Octokit({
    auth: session.accessToken
  })

  try {
    // Use GitHub's code search API
    // Search for files in the repository with the query
    const searchQuery = `${query} in:path repo:${owner}/${repo} extension:${extension}`
    
    const { data } = await octokit.search.code({
      q: searchQuery,
      per_page: 100, // Maximum allowed
      sort: 'indexed',
      order: 'desc'
    })

    // Transform search results to match our file format
    const files = data.items.map(item => ({
      name: item.name,
      path: item.path,
      type: 'file' as const,
      size: 0, // GitHub search API doesn't return file size
      sha: item.sha,
      html_url: item.html_url,
      repository: item.repository.name
    }))

    return NextResponse.json({
      files,
      totalCount: data.total_count,
      incomplete: data.incomplete_results,
      query: searchQuery
    })
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error'
    const errorStatus = error instanceof Error && 'status' in error ? (error as Error & { status: number }).status : 500
    
    // Handle rate limiting
    if (errorStatus === 403) {
      return NextResponse.json(
        { 
          error: 'Search API rate limit exceeded',
          details: 'Please wait a moment before searching again'
        },
        { status: 429 }
      )
    }
    
    return NextResponse.json(
      { 
        error: 'Failed to search files',
        details: errorMessage
      },
      { status: errorStatus }
    )
  }
}