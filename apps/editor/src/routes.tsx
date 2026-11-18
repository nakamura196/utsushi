// Page routes (replaces the Next.js app/ directory).
// Each editor mode is its own chunk (src/pages/EditorModeSwitch.tsx): the OCR editor
// pulls in OpenSeadragon, dnd-kit and OCR.

import { createBrowserRouter, Navigate, useLocation, useParams } from 'react-router'
import { LocaleLayout } from './LocaleLayout'
import { detectLocale } from './i18n/routing'
import { Link } from './i18n/navigation'
import Home from './pages/Home'
import GitHub from './pages/GitHub'
import Help from './pages/Help'
import Documentation from './pages/Documentation'
import News from './pages/News'
import Simple from './pages/Simple'
// Small: picks OCR or genetic mode from the repository and lazy-loads that editor.
import EditorModeSwitch from './pages/EditorModeSwitch'


/** `/` → `/en` or `/ja` from the browser's languages. */
function RootRedirect() {
  const { search, hash } = useLocation()
  return <Navigate to={`/${detectLocale()}${search}${hash}`} replace />
}

/**
 * `/tei/:owner/:repo/*` (shared links) → the editor with the file in the query.
 * The per-file OGP title the Next version made on the server is dropped.
 */
function TeiRedirect() {
  const { owner = '', repo = '', '*': path = '' } = useParams()
  const q = new URLSearchParams({ gh_owner: owner, gh_repo: repo, gh_path: path })
  return <Navigate to={`/${detectLocale()}/editor?${q.toString()}`} replace />
}

function NotFound() {
  return (
    <div className="min-h-screen flex flex-col items-center justify-center gap-4">
      <h1 className="text-2xl font-bold">404</h1>
      <Link href="/" className="text-[var(--ds-primary)] underline">
        Home
      </Link>
    </div>
  )
}

export const router = createBrowserRouter([
  { path: '/', element: <RootRedirect /> },
  { path: '/tei/:owner/:repo/*', element: <TeiRedirect /> },
  {
    path: '/:locale',
    element: <LocaleLayout />,
    children: [
      { index: true, element: <Home /> },
      { path: 'editor', element: <EditorModeSwitch /> },
      { path: 'github', element: <GitHub /> },
      { path: 'help', element: <Help /> },
      { path: 'documentation', element: <Documentation /> },
      { path: 'news', element: <News /> },
      { path: 'simple', element: <Simple /> },
      { path: '*', element: <NotFound /> },
    ],
  },
])
