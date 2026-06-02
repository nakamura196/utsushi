import type { Metadata } from 'next'

interface Props {
  params: Promise<{
    owner: string
    repo: string
    path: string[]
  }>
}

// Generate metadata dynamically based on TEI file content
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { owner, repo, path } = await params
  const filePath = path.join('/')

  try {
    // Fetch TEI file from GitHub API
    const response = await fetch(
      `https://api.github.com/repos/${owner}/${repo}/contents/${filePath}`,
      {
        headers: {
          Accept: 'application/vnd.github.v3+json',
        },
        next: { revalidate: 3600 }, // Cache for 1 hour
      }
    )

    if (!response.ok) {
      return {
        title: 'TEI/OCR Editor',
        description: 'Edit TEI/XML zones with OCR image viewer',
      }
    }

    const data = await response.json()
    
    // Decode base64 content
    const content = Buffer.from(data.content, 'base64').toString('utf-8')
    
    // Parse TEI title from XML
    const titleMatch = content.match(/<title[^>]*>([\s\S]*?)<\/title>/)
    const title = titleMatch ? titleMatch[1].trim().replace(/\s+/g, ' ') : 'Untitled TEI Document'
    
    // Build URL for this specific file
    const pageUrl = `/tei/${owner}/${repo}/${filePath}`
    
    return {
      title: `${title} - TEI/OCR Editor`,
      description: `Edit "${title}" from ${owner}/${repo}`,
      openGraph: {
        title: `${title} - TEI/OCR Editor`,
        description: `Edit "${title}" from ${owner}/${repo}`,
        type: 'website',
        url: pageUrl,
        images: [
          {
            url: '/og-image.png', // TODO: Generate dynamic OG image
            width: 1200,
            height: 630,
            alt: title,
          },
        ],
      },
      twitter: {
        card: 'summary_large_image',
        title: `${title} - TEI/OCR Editor`,
        description: `Edit "${title}" from ${owner}/${repo}`,
        images: ['/og-image.png'],
      },
    }
  } catch (error) {
    console.error('Error generating metadata:', error)
    return {
      title: 'TEI/OCR Editor',
      description: 'Edit TEI/XML zones with OCR image viewer',
    }
  }
}

export default async function TEIEditorPage({ params }: Props) {
  const { owner, repo, path } = await params
  const filePath = path.join('/')
  
  // Redirect to main editor with query params
  const url = new URL('/editor', process.env.NEXT_PUBLIC_BASE_URL || 'http://localhost:3000')
  url.searchParams.set('gh_owner', owner)
  url.searchParams.set('gh_repo', repo)
  url.searchParams.set('gh_path', filePath)
  
  return (
    <div className="min-h-screen flex items-center justify-center">
      <div className="text-center">
        <h1 className="text-2xl font-bold mb-4">Loading TEI Editor...</h1>
        <p className="text-[var(--ds-fg-muted)]">Redirecting to editor with file: {owner}/{repo}/{filePath}</p>
        <meta httpEquiv="refresh" content={`0; url=${url.toString()}`} />
      </div>
    </div>
  )
}