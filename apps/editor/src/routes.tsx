// Page routes (replaces the Next.js app/ directory).
// Each editor mode is its own chunk (src/pages/EditorModeSwitch.tsx): the OCR editor
// pulls in OpenSeadragon, dnd-kit and OCR.

import { lazy, Suspense } from 'react'
import { createBrowserRouter, Navigate, useLocation, useParams } from 'react-router'
import { LocaleLayout } from './LocaleLayout'
import { detectLocale } from './i18n/routing'
import { Link } from './i18n/navigation'
import Home from './pages/Home'
import GitHub from './pages/GitHub'
import News from './pages/News'
import NewsDetail from './pages/NewsDetail'
import Simple from './pages/Simple'
// Small: picks OCR or genetic mode from the repository and lazy-loads that editor.
import EditorModeSwitch from './pages/EditorModeSwitch'
import { MissingPage } from '@/components/StaleVersion'
// Book view of book-based modes (genetic); its own chunk, never loaded by OCR users.
const Books = lazy(() => import('./pages/Books'))
// The documentation holds all the Markdown text, so it is its own chunk too.
const Docs = lazy(() => import('./pages/Docs'))


/**
 * `/help` and `/documentation` (old links) → the matching documentation page.
 * `/help#mode-<id>` (used by the top page before) → `/docs/modes/<id>`; the OCR TEI format that
 * `/documentation` described is now `/docs/modes/ocr/data-format`.
 */
function DocsRedirect({ from }: { from: 'help' | 'documentation' }) {
  const { locale } = useParams()
  const { hash } = useLocation()
  const mode = /^#mode-([a-z0-9-]+)$/.exec(hash)?.[1]
  const to = mode ? `/docs/modes/${mode}` : from === 'documentation' ? '/docs/modes/ocr/data-format' : '/docs'
  return <Navigate to={`/${locale}${to}`} replace />
}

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
  const { search } = useLocation()
  const incoming = new URLSearchParams(search)
  const branch = (incoming.get('gh_branch') || incoming.get('branch') || '').trim()
  const q = new URLSearchParams({ gh_owner: owner, gh_repo: repo, gh_path: path })
  if (branch) q.set('gh_branch', branch)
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
      { path: 'editor', errorElement: <MissingPage />, element: <EditorModeSwitch /> },
      { path: 'github', element: <GitHub /> },
      {
        path: 'books',
        errorElement: <MissingPage />,
        element: (
          <Suspense fallback={<div className="flex items-center justify-center h-screen">Loading...</div>}>
            <Books />
          </Suspense>
        ),
      },
      {
        path: 'docs/*',
        errorElement: <MissingPage />,
        element: (
          <Suspense fallback={<div className="flex items-center justify-center h-screen">Loading...</div>}>
            <Docs />
          </Suspense>
        ),
      },
      { path: 'help', element: <DocsRedirect from="help" /> },
      { path: 'documentation', element: <DocsRedirect from="documentation" /> },
      { path: 'news', element: <News /> },
      { path: 'news/:id', element: <NewsDetail /> },
      { path: 'simple', element: <Simple /> },
      { path: '*', element: <NotFound /> },
    ],
  },
])
