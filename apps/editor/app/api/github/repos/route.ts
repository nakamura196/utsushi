import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { Octokit } from '@octokit/rest'
import { authOptions } from '@/lib/auth'
import { tokenInvalidResponse } from '@/lib/github-api-response'

export async function GET() {
  const session = await getServerSession(authOptions)
  
  if (!session?.accessToken) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const octokit = new Octokit({
    auth: session.accessToken
  })

  try {
    // Get current user info
    const { data: user } = await octokit.users.getAuthenticated()
    
    // Get user's repositories (including ones from organizations where user is a member)
    const { data: userRepos } = await octokit.repos.listForAuthenticatedUser({
      sort: 'updated',
      per_page: 100,
      affiliation: 'owner,collaborator,organization_member'
    })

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