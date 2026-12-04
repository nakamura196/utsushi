import { useState, useEffect, useCallback, Suspense } from 'react'
import { useSession } from '@/lib/session'
import { useRouter } from '@/src/i18n/navigation'
import { useSearchParams } from '@/src/navigation'
import { SimpleHeader } from '@/components/layout/SimpleHeader'
import { Footer } from '@/components/layout/Footer'
import { useTranslations } from 'use-intl'
import { GitHubRepoList, GitHubRepo } from '@/components/github/GitHubRepoList'
import { GitHubFileList, GitHubFile } from '@/components/github/GitHubFileList'
import { PublicRepoPicker } from '@/components/github/PublicRepoPicker'
import { CreateFileDialog } from '@/components/dialogs/CreateFileDialog'
import { useRepoAccess } from '@/lib/repo-access'
import { TrialBanner } from '@/components/TrialBanner'
import { Link } from '@/src/i18n/navigation'
import { booksConfigOf, resolveEditorMode } from '@/lib/editor-mode'

function GitHubBrowserContent() {
  const { data: session, status } = useSession()
  // Signed out: open public repositories by name (docs/plans/public-trial.md, B).
  const ready = status !== 'loading'
  const router = useRouter()
  const searchParams = useSearchParams()
  const t = useTranslations('GitHubBrowser')
  const [selectedRepo, setSelectedRepo] = useState<GitHubRepo | null>(null)
  const [showCreateDialog, setShowCreateDialog] = useState(false)
  const selectedBranch = (searchParams.get('branch') || searchParams.get('gh_branch') || '').trim() || undefined
  // Folders organised by books (the nearest .tei-editor.json is "genetic", or has "books") get a link to the
  // book view of that config's folder (docs/plans/editor-modes.md, "Per-folder configuration").
  const [folder, setFolder] = useState('')
  const [bookView, setBookView] = useState<{ key: string; folder: string } | null>(null)
  const repoAccess = useRepoAccess(selectedRepo?.owner, selectedRepo?.name)
  const selectedKey = selectedRepo ? `${selectedRepo.owner}/${selectedRepo.name}@${selectedBranch ?? ''}:${folder}` : null

  useEffect(() => {
    setBookView(null)
    if (!selectedRepo || !ready) return
    let cancelled = false
    const key = `${selectedRepo.owner}/${selectedRepo.name}@${selectedBranch ?? ''}:${folder}`
    resolveEditorMode(selectedRepo.owner, selectedRepo.name, undefined, selectedBranch, folder).then(
      (config) => {
        if (!cancelled && booksConfigOf(config)) setBookView({ key, folder: config.base })
      },
      () => {},
    )
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedKey, ready])

  // Load selected repo from URL on mount
  useEffect(() => {
    const owner = searchParams.get('owner')
    const repo = searchParams.get('repo')
    
    if (owner && repo && ready) {
      setSelectedRepo((prev) =>
        prev && prev.owner === owner && prev.name === repo
          ? prev
          : {
              id: 0, // Temporary ID, will be updated when repo list loads
              name: repo,
              fullName: `${owner}/${repo}`,
              owner: owner,
              defaultBranch: 'main',
              description: null,
              private: false,
              updatedAt: new Date().toISOString(),
            },
      )
    }
  }, [searchParams, ready])

  // Update URL when repo is selected
  const handleRepoSelect = (repo: GitHubRepo | null) => {
    const isSameRepo = Boolean(repo && selectedRepo && repo.owner === selectedRepo.owner && repo.name === selectedRepo.name)
    setSelectedRepo(repo)
    
    if (repo) {
      // Update URL with selected repo; clear branch when switching to another repository.
      const params = new URLSearchParams(window.location.search)
      const alreadyMatching = params.get('owner') === repo.owner && params.get('repo') === repo.name
      if (isSameRepo && alreadyMatching) return
      params.set('owner', repo.owner)
      params.set('repo', repo.name)
      if (!isSameRepo) {
        params.delete('branch')
        params.delete('gh_branch')
      }
      router.push(`/github?${params.toString()}`)
    } else {
      // Clear URL params if no repo selected
      router.push('/github')
    }
  }

  const handleBranchChange = useCallback((nextBranch: string | undefined) => {
    const params = new URLSearchParams(window.location.search)
    params.delete('gh_branch')
    if (nextBranch) {
      params.set('branch', nextBranch)
    } else {
      params.delete('branch')
    }
    router.push(`/github?${params.toString()}`)
  }, [router])

  const handleFileSelect = (file: GitHubFile) => {
    if (!selectedRepo || file.type !== 'file') return
    const q = new URLSearchParams({
      gh_owner: selectedRepo.owner,
      gh_repo: selectedRepo.name,
      gh_path: file.path,
    })
    if (selectedBranch) q.set('gh_branch', selectedBranch)
    router.push(`/editor?${q.toString()}`)
  }

  const handleFileCreated = (owner: string, repo: string, path: string, branch?: string) => {
    // Navigate to the editor with the newly created file
    const q = new URLSearchParams({ gh_owner: owner, gh_repo: repo, gh_path: path })
    if (branch) q.set('gh_branch', branch)
    router.push(`/editor?${q.toString()}`)
  }

  if (!ready) {
    return (
      <div className="min-h-screen flex flex-col">
        <SimpleHeader />
        <div className="flex-1 flex items-center justify-center text-[var(--ds-fg-muted)]">{t('loading')}</div>
        <Footer />
      </div>
    )
  }

  const openPublicRepo = (owner: string, name: string) =>
    handleRepoSelect({
      id: 0,
      name,
      fullName: `${owner}/${name}`,
      owner,
      defaultBranch: 'main',
      description: null,
      private: false,
      updatedAt: new Date().toISOString(),
    })

  // Full-height two-pane layout: each pane scrolls on its own, so a long repo
  // list (100+) stays usable. On narrow screens the panes stack and the page scrolls.
  return (
    <div className="min-h-screen lg:h-screen flex flex-col bg-[var(--ds-surface)]">
      <SimpleHeader />

      <div className="flex-1 min-h-0 w-full flex flex-col px-4 py-3 gap-3">
        <div className="flex items-center justify-between gap-4">
          <h1 className="text-lg font-semibold text-[var(--ds-fg)]">
            {t('title')}
          </h1>
          {session && (
            <button
              onClick={() => setShowCreateDialog(true)}
              className="shrink-0 whitespace-nowrap px-3 py-1.5 text-sm bg-[var(--ds-primary)] text-white rounded-md hover:bg-[var(--ds-primary-hover)] transition-colors flex items-center gap-2 cursor-pointer"
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
              </svg>
              {t('createNewFile')}
            </button>
          )}
        </div>

        <div className="flex-1 min-h-0 flex flex-col lg:flex-row gap-4">
          {/* Repository List */}
          <section
            aria-label={t('yourRepositories')}
            className="flex flex-col min-h-0 h-[70vh] lg:h-auto lg:flex-1 lg:basis-0 lg:min-w-0"
          >
            {session ? (
              <GitHubRepoList
                fill
                className="flex-1"
                onRepoSelect={handleRepoSelect}
                selectedRepoId={selectedRepo?.id}
                selectedRepoFullName={selectedRepo ? `${selectedRepo.owner}/${selectedRepo.name}` : undefined}
              />
            ) : (
              <PublicRepoPicker onOpen={openPublicRepo} />
            )}
          </section>

          {/* File Browser */}
          <section className="flex-1 lg:basis-0 min-w-0 min-h-0 flex flex-col">
            {selectedRepo && (
              <TrialBanner owner={selectedRepo.owner} repo={selectedRepo.name} access={repoAccess} className="rounded border" />
            )}
            {selectedRepo && bookView && bookView.key === selectedKey && (
              <div className="mb-3 p-3 rounded-lg border border-[var(--ds-primary)] bg-[var(--ds-bg)] text-sm flex flex-wrap items-center gap-3">
                <span className="flex-1">{t('bookRepository')}</span>
                <Link
                  href={`/books?${new URLSearchParams({
                    owner: selectedRepo.owner,
                    repo: selectedRepo.name,
                    ...(selectedBranch ? { branch: selectedBranch } : {}),
                    ...(bookView.folder ? { folder: bookView.folder } : {}),
                  }).toString()}`}
                  className="px-3 py-1.5 rounded bg-[var(--ds-primary)] text-white hover:bg-[var(--ds-primary-hover)]"
                >
                  {t('openBookView')}
                </Link>
              </div>
            )}
            {selectedRepo ? (
              <GitHubFileList
                fill
                className="flex-1"
                repo={selectedRepo}
                branch={selectedBranch}
                onBranchChange={handleBranchChange}
                onFileSelect={handleFileSelect}
                onPathChange={setFolder}
              />
            ) : (
              <div className="flex-1 flex items-center justify-center rounded-lg border border-dashed border-[var(--ds-border)] p-8 text-sm text-[var(--ds-fg-muted)]">
                {t('selectRepoPrompt')}
              </div>
            )}
          </section>
        </div>
      </div>

      {/* Create File Dialog */}
      <CreateFileDialog
        isOpen={showCreateDialog}
        onClose={() => setShowCreateDialog(false)}
        onFileCreated={handleFileCreated}
        branchTarget={
          selectedRepo && selectedBranch
            ? { owner: selectedRepo.owner, repo: selectedRepo.name, branch: selectedBranch }
            : undefined
        }
      />
    </div>
  )
}

export default function GitHubBrowser() {
  return (
    <Suspense fallback={<div className="flex items-center justify-center h-screen">Loading...</div>}>
      <GitHubBrowserContent />
    </Suspense>
  )
}