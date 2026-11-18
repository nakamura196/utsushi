// Drop-in replacement for the parts of `next/navigation` the app uses, backed by
// react-router. Call sites only changed their import path.
//
// - `useRouter().push/replace` take a full path or a query-only `?a=b`
//   (react-router resolves `?…` against the current path, as Next does).
// - `useSearchParams()` returns read-only params, like Next's.

import { useMemo } from 'react'
import {
  useLocation,
  useNavigate,
  useParams as useRouterParams,
  useSearchParams as useRouterSearchParams,
} from 'react-router'

export interface AppRouter {
  push: (href: string, options?: { scroll?: boolean }) => void
  replace: (href: string, options?: { scroll?: boolean }) => void
  back: () => void
}

export function useRouter(): AppRouter {
  const navigate = useNavigate()
  return useMemo(
    () => ({
      push: (href) => void navigate(href),
      replace: (href) => void navigate(href, { replace: true }),
      back: () => void navigate(-1),
    }),
    [navigate],
  )
}

export function useSearchParams(): URLSearchParams {
  return useRouterSearchParams()[0]
}

export function usePathname(): string {
  return useLocation().pathname
}

export function useParams<T extends Record<string, string | undefined> = Record<string, string | undefined>>(): T {
  return useRouterParams() as T
}
