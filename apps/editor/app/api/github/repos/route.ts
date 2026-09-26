import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { Octokit } from '@octokit/rest'
import { authOptions } from '@/lib/auth'
import { tokenInvalidResponse } from '@/lib/github-api-response'

// Returns one page (100 repos) at a time, plus the number of the last page, so the
// browser can show the first page at once and fetch the rest in parallel. Following
// all pages here took ~1.5 s per page in sequence (12 s for 800 repos).
export async function GET(request: NextRequest) {
  const session = await getServerSession(authOptions)
  
  if (!session?.accessToken) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const page = Math.max(1, Number(request.nextUrl.searchParams.get('page')) || 1)

  const octokit = new Octokit({
    auth: session.accessToken
  })

  try {
    // Get current user info and one page of the user's repositories (including ones
    // from organizations where the user is a member)
    const [{ data: user }, reposResponse] = await Promise.all([
      octokit.users.getAuthenticated(),
      octokit.repos.listForAuthenticatedUser({
        sort: 'updated',
        per_page: 100,
        page,
        affiliation: 'owner,collaborator,organization_member'
      })
    ])
    const userRepos = reposResponse.data
    const lastPage = Number(reposResponse.headers.link?.match(/[?&]page=(\d+)[^>]*>;\s*rel="last"/)?.[1]) || page

    // Mark repos as personal or organization based on owner
    const reposWithSource = userRepos.map(repo => ({
      ...repo,
      isOrg: repo.owner.login !== user.login
    }))
    
    // Sort by updated date
    const sortedRepos = reposWithSource.sort((a, b) => {
      const dateA = a.updated_at ? new Date(a.updated_at).getTime() : 0
      const dateB = b.updated_at ? new Date(b.updated_at).getTime() : 0
      return dateB - dateA
    })

    return NextResponse.json({
      page,
      lastPage,
      repos: sortedRepos.map(repo => ({
        id: repo.id,
        name: repo.name,
        fullName: repo.full_name,
        owner: repo.owner.login,
        defaultBranch: repo.default_branch,
        private: repo.private,
        updatedAt: repo.updated_at,
        description: repo.description,
        isOrg: repo.isOrg
      }))
    })
  } catch (error) {
    const reauth = tokenInvalidResponse(error)
    if (reauth) return reauth
    console.error('Error fetching repositories:', error)
    return NextResponse.json(
      { error: 'Failed to fetch repositories', details: error instanceof Error ? error.message : 'Unknown error' },
      { status: 500 }
    )
  }
}