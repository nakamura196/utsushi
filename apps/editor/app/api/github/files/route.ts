import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { Octokit } from '@octokit/rest'
import { authOptions } from '@/lib/auth'
import { GitHubTreeAPI } from '@/lib/github-tree-api'
import { tokenInvalidResponse } from '@/lib/github-api-response'
import { commitReplacingPreviousSave } from '@/lib/github-squash-save'

/** Hard cap GitHub's "Get repository content" endpoint puts on a directory
 *  listing. Past this many entries it truncates, silently: no error, no flag. */
const CONTENTS_API_MAX_FILES = 1000

/** List a directory through the tree API, which has no such cap. */
async function listViaTreeApi(
  accessToken: string,
  owner: string,
  repo: string,
  path: string
) {
  const treeAPI = new GitHubTreeAPI(accessToken)
  const files = await treeAPI.getFiles(owner, repo, path, false)

  return {
    type: 'directory' as const,
    files,
    totalFiles: files.length,
    truncated: false,
    method: 'tree-api' as const
  }
}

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

      // The contents API caps a directory listing at CONTENTS_API_MAX_FILES and
      // says nothing about it — no error, no flag. A listing that lands exactly
      // on the cap is therefore assumed to be cut short, and we re-read the
      // directory through the tree API, which has no such limit.
      if (data.length >= CONTENTS_API_MAX_FILES) {
        return NextResponse.json(await listViaTreeApi(session.accessToken, owner, repo, path))
      }

      const files = data.map(item => ({
        name: item.name,
        path: item.path,
        type: item.type,
        size: item.size,
        sha: item.sha
      }))

      return NextResponse.json({
        type: 'directory',
        files,
        totalFiles: files.length,
        truncated: false,
        method: 'contents-api'
      })
    } catch (contentsError: unknown) {
      // If we get a 403 or error about too many files, use tree API
      const error = contentsError as Error & { status?: number; message?: string }
      if (error.status === 403 || error.message?.includes('too many files')) {
        return NextResponse.json(await listViaTreeApi(session.accessToken, owner, repo, path))
      }

      // Re-throw if it's not a "too many files" error
      throw contentsError
    }
  } catch (error) {
    const reauth = tokenInvalidResponse(error)
    if (reauth) return reauth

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
  const { owner, repo, path, content, message, sha, squashConsecutive } = body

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
    // Repeated saves of the same file fold into the previous commit.
    if (squashConsecutive) {
      const squashed = await commitReplacingPreviousSave(octokit, {
        owner,
        repo,
        path,
        content,
        message,
        sha,
      }).catch((error) => {
        if ((error as { status?: number })?.status === 401) throw error
        console.warn('Squashing the save failed; making a normal commit', error)
        return null
      })
      if (squashed) {
        return NextResponse.json({
          commit: { sha: squashed.commitSha },
          squashed: true,
        })
      }
    }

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
    const reauth = tokenInvalidResponse(error)
    if (reauth) return reauth
    // Surface GitHub's actual reason (e.g. "sha wasn't supplied", insufficient
    // permission, path already exists) instead of a generic message, so the
    // user can tell a write-conflict from a permission problem.
    const status = (error as { status?: number })?.status ?? 500
    const message =
      (error as { response?: { data?: { message?: string } } })?.response?.data?.message ??
      (error as Error)?.message ??
      'Failed to save file'
    return NextResponse.json({ error: message }, { status })
  }
}