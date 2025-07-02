'use client'

import { useState, useEffect, Suspense } from 'react'
import { useSession } from 'next-auth/react'
import { useRouter } from '@/src/i18n/navigation'
import { useSearchParams } from 'next/navigation'
import { SimpleHeader } from '@/components/layout/SimpleHeader'
import { Footer } from '@/components/layout/Footer'
import { useTranslations } from 'next-intl'
import { GitHubRepoList, GitHubRepo } from '@/components/github/GitHubRepoList'
import { GitHubFileList, GitHubFile } from '@/components/github/GitHubFileList'

function GitHubBrowserContent() {
  const { data: session } = useSession()
  const router = useRouter()
  const searchParams = useSearchParams()
  const t = useTranslations('GitHubBrowser')
  const [selectedRepo, setSelectedRepo] = useState<GitHubRepo | null>(null)

  // Load selected repo from URL on mount
  useEffect(() => {
    const owner = searchParams.get('owner')
    const repo = searchParams.get('repo')
    
    if (owner && repo && session) {
      // Set temporary repo object - will be replaced when repo list loads
      setSelectedRepo({
        id: 0, // Temporary ID, will be updated when repo list loads
        name: repo,
        fullName: `${owner}/${repo}`,
        owner: owner,
        defaultBranch: 'main',
        description: null,
        private: false,
        updatedAt: new Date().toISOString()
      })
    }
  }, [searchParams, session])

  // Update URL when repo is selected
  const handleRepoSelect = (repo: GitHubRepo | null) => {
    setSelectedRepo(repo)
    
    if (repo) {
      // Update URL with selected repo
      const params = new URLSearchParams(window.location.search)
      params.set('owner', repo.owner)
      params.set('repo', repo.name)
      router.push(`/github?${params.toString()}`)
    } else {
      // Clear URL params if no repo selected
      router.push('/github')
    }
  }

  const handleFileSelect = (file: GitHubFile) => {
    if (!selectedRepo || file.type !== 'file') return
    
    router.push(`/editor?gh_owner=${selectedRepo.owner}&gh_repo=${selectedRepo.name}&gh_path=${file.path}`)
  }

  if (!session) {
    return (
      <div className="min-h-screen flex flex-col">
        <SimpleHeader />
        <div className="flex-1 flex items-center justify-center">
          <div className="text-center">
            <h1 className="text-2xl font-bold mb-4">{t('signInRequired')}</h1>
            <p className="text-gray-600 dark:text-gray-300">
              {t('signInMessage')}
            </p>
          </div>
        </div>
        <Footer />
      </div>
    )
  }

  return (
    <div className="min-h-screen flex flex-col bg-gray-50 dark:bg-gray-900">
      <SimpleHeader />
      
      <div className="flex-1 max-w-7xl mx-auto px-4 py-8 w-full">
        <h1 className="text-3xl font-bold mb-8 text-gray-900 dark:text-white">
          {t('title')}
        </h1>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          {/* Repository List */}
          <div className="lg:col-span-1">
            <h2 className="text-xl font-semibold mb-4 text-gray-800 dark:text-gray-200">
              {t('yourRepositories')}
            </h2>
            <GitHubRepoList
              onRepoSelect={handleRepoSelect}
              selectedRepoId={selectedRepo?.id}
              selectedRepoFullName={selectedRepo ? `${selectedRepo.owner}/${selectedRepo.name}` : undefined}
            />
          </div>

          {/* File Browser */}
          <div className="lg:col-span-2">
            {selectedRepo && (
              <GitHubFileList
                repo={selectedRepo}
                onFileSelect={handleFileSelect}
              />
            )}
          </div>
        </div>
      </div>

      <Footer />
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