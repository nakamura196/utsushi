import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { GitHubTreeAPI } from '@/lib/github-tree-api'
import { tokenInvalidResponse } from '@/lib/github-api-response'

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

  try {
    // GitHub's search API doesn't support partial filename matching well
    // So we'll use the tree API to get all files and filter locally
    const treeAPI = new GitHubTreeAPI(session.accessToken)
    const allFiles = await treeAPI.getFiles(owner, repo, '', true) // recursive
    
    // Filter files by extension and query
    const filteredFiles = allFiles.filter(file => {
      if (file.type !== 'file') return false
      if (!file.name.toLowerCase().endsWith(`.${extension}`)) return false
      
      // Check if query matches filename or path (partial match)
      const searchLower = query.toLowerCase()
      return file.name.toLowerCase().includes(searchLower) || 
             file.path.toLowerCase().includes(searchLower)
    })
    
    // Limit results to 100 to match GitHub's limit
    const limitedFiles = filteredFiles.slice(0, 100)

    return NextResponse.json({
      files: limitedFiles,
      totalCount: filteredFiles.length,
      incomplete: false,
      query: query
    })
  } catch (error) {
    const reauth = tokenInvalidResponse(error)
    if (reauth) return reauth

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