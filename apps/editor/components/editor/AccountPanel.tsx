import { useTranslations } from 'use-intl'
import { LogIn, LogOut } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { signOut, useSession } from '@/lib/session'

interface AccountPanelProps {
  /** Edits that leaving for GitHub's sign-in page would lose. */
  losesEdits: boolean
  onSignIn: () => void
}

/** Sign in to and out of GitHub. */
export function AccountPanel({ losesEdits, onSignIn }: AccountPanelProps) {
  const t = useTranslations('Editor.account')
  const { data: session } = useSession()
  const user = session?.user

  return (
    <div className="h-full overflow-y-auto p-4 flex flex-col items-start gap-4 bg-[var(--ds-bg)]" data-testid="account-panel">
      <h2 className="text-lg font-medium text-[var(--ds-fg)]">{t('title')}</h2>
      {user ? (
        <>
          <div className="flex items-center gap-3 min-w-0 max-w-full">
            {user.image && <img src={user.image} alt="" className="w-10 h-10 rounded-full" />}
            <div className="min-w-0">
              <p className="font-medium text-[var(--ds-fg)] truncate">{user.name || user.login}</p>
              <p className="text-sm text-[var(--ds-fg-muted)] truncate">{user.login}</p>
            </div>
          </div>
          <Button variant="outline" onClick={() => signOut()}>
            <LogOut aria-hidden className="w-4 h-4 mr-2" />
            {t('signOut')}
          </Button>
        </>
      ) : (
        <>
          <p className="text-sm text-[var(--ds-fg)]">{t('why')}</p>
          {losesEdits && <p className="text-sm text-red-700 dark:text-red-300">{t('losesEdits')}</p>}
          <Button onClick={onSignIn}>
            <LogIn aria-hidden className="w-4 h-4 mr-2" />
            {t('signIn')}
          </Button>
        </>
      )}
    </div>
  )
}
