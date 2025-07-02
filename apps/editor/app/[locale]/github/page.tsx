'use client'

import { useState } from 'react'
import { useSession } from 'next-auth/react'
import { useRouter } from '@/src/i18n/navigation'
import { SimpleHeader } from '@/components/layout/SimpleHeader'
import { Footer } from '@/components/layout/Footer'
import { useTranslations } from 'next-intl'
import { GitHubRepoList, GitHubRepo } from '@/components/github/GitHubRepoList'
import { GitHubFileList, GitHubFile } from '@/components/github/GitHubFileList'

export default function GitHubBrowser() {
  const { data: session } = useSession()
  const router = useRouter()
  const t = useTranslations('GitHubBrowser')
  const [selectedRepo, setSelectedRepo] = useState<GitHubRepo | null>(null)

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
              onRepoSelect={setSelectedRepo}
              selectedRepoId={selectedRepo?.id}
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