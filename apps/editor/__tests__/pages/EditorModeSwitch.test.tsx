// The /editor route chooses the editor from the repository. The OCR editor
// itself is not changed; these tests check it is still what opens whenever
// there is no `.tei-editor.json`, and that it never opens a genetic repository.

import { act, render, screen, fireEvent } from '@testing-library/react'
import type { MockedFunction } from 'vitest'
import EditorModeSwitch from '@/src/pages/EditorModeSwitch'
import { resolveEditorMode, ModeConfigError, type EditorModeConfig } from '@/lib/editor-mode'
import { useSession } from '@/lib/session'

let params = new URLSearchParams()
vi.mock('@/src/navigation', () => ({ useSearchParams: () => params }))
vi.mock('@/lib/session', () => ({ useSession: vi.fn() }))
vi.mock('@/lib/editor-mode', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/editor-mode')>()),
  resolveEditorMode: vi.fn(),
}))
// Stand-ins for the two editors: only which one mounts matters here.
vi.mock('@/src/pages/Editor', () => ({
  default: ({ books }: { books?: unknown }) => <div data-testid="ocr-editor" data-books={JSON.stringify(books ?? null)} />,
}))
vi.mock('@/src/pages/GeneticEditor', () => ({
  default: ({ config }: { config: EditorModeConfig }) => <div data-testid="genetic-editor">{config.profile}</div>,
}))

const mockResolve = resolveEditorMode as MockedFunction<typeof resolveEditorMode>
const mockSession = useSession as MockedFunction<typeof useSession>

function signedIn(status: 'authenticated' | 'unauthenticated' | 'loading' = 'authenticated') {
  mockSession.mockReturnValue({ data: null, status, update: vi.fn() } as unknown as ReturnType<typeof useSession>)
}

function deferred<T>() {
  let resolve!: (v: T) => void
  let reject!: (e: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

const ghFile = (owner: string, repo: string) =>
  new URLSearchParams({ gh_owner: owner, gh_repo: repo, gh_path: 'a/b.xml' })

beforeEach(() => {
  mockResolve.mockReset()
  params = new URLSearchParams()
  signedIn()
})

it('no GitHub file in the URL (sample, local file): the OCR editor, without any lookup', async () => {
  params = new URLSearchParams({ sample: 'japanese' })
  render(<EditorModeSwitch />)
  expect(await screen.findByTestId('ocr-editor')).toBeInTheDocument()
  expect(mockResolve).not.toHaveBeenCalled()
})

it('signed out: the OCR editor as before, without any lookup', async () => {
  params = ghFile('toyo-bunko', 'kanseki-tei')
  signedIn('unauthenticated')
  render(<EditorModeSwitch />)
  expect(await screen.findByTestId('ocr-editor')).toBeInTheDocument()
  expect(mockResolve).not.toHaveBeenCalled()
})

it('session still loading: waits, opens no editor yet', () => {
  params = ghFile('o', 'r')
  signedIn('loading')
  render(<EditorModeSwitch />)
  expect(screen.queryByTestId('ocr-editor')).toBeNull()
  expect(screen.queryByTestId('genetic-editor')).toBeNull()
})

it('repository without .tei-editor.json: the OCR editor', async () => {
  params = ghFile('toyo-bunko', 'kanseki-tei')
  mockResolve.mockResolvedValue({ mode: 'ocr', source: 'default' })
  render(<EditorModeSwitch />)
  expect(await screen.findByTestId('ocr-editor')).toBeInTheDocument()
  expect(mockResolve).toHaveBeenCalledWith('toyo-bunko', 'kanseki-tei')
})

it('genetic repository: the genetic editor; the OCR editor never mounts, even before the answer', async () => {
  params = ghFile('iida', 'ge-work')
  const answer = deferred<EditorModeConfig>()
  mockResolve.mockReturnValue(answer.promise)
  render(<EditorModeSwitch />)
  expect(screen.queryByTestId('ocr-editor')).toBeNull()
  await act(async () => answer.resolve({ mode: 'genetic', profile: 'ge-v1', source: 'file' }))
  expect(await screen.findByTestId('genetic-editor')).toHaveTextContent('ge-v1')
  expect(screen.queryByTestId('ocr-editor')).toBeNull()
})

it('unreadable .tei-editor.json: an error with "try again", not the OCR editor', async () => {
  params = ghFile('o', 'r')
  mockResolve
    .mockRejectedValueOnce(new ModeConfigError('unknown-mode', 'Unknown mode'))
    .mockResolvedValueOnce({ mode: 'ocr', source: 'default' })
  render(<EditorModeSwitch />)
  expect(await screen.findByRole('alert')).toHaveTextContent('Unknown mode')
  expect(screen.queryByTestId('ocr-editor')).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'retry' }))
  expect(await screen.findByTestId('ocr-editor')).toBeInTheDocument()
  expect(mockResolve).toHaveBeenCalledTimes(2)
})

it('OCR editor saves to another repository: it stays mounted during the new lookup', async () => {
  params = ghFile('toyo-bunko', 'a')
  mockResolve.mockResolvedValueOnce({ mode: 'ocr', source: 'default' })
  const { rerender } = render(<EditorModeSwitch />)
  const editor = await screen.findByTestId('ocr-editor')

  const second = deferred<EditorModeConfig>()
  mockResolve.mockReturnValueOnce(second.promise)
  params = ghFile('toyo-bunko', 'b')
  rerender(<EditorModeSwitch />)
  // Same element: not unmounted while the lookup is pending (keeps its undo history).
  expect(screen.getByTestId('ocr-editor')).toBe(editor)
  await act(async () => second.resolve({ mode: 'ocr', source: 'default' }))
  expect(screen.getByTestId('ocr-editor')).toBe(editor)
})

it('passes gh_branch to resolveEditorMode when present in the URL', async () => {
  params = new URLSearchParams({
    gh_owner: 'toyo-bunko',
    gh_repo: 'toyo_urenja_tei',
    gh_path: 'docs/001.xml',
    gh_branch: 'feat/trial',
  })
  mockResolve.mockResolvedValue({ mode: 'genetic', profile: 'ge-v1', source: 'file' })
  render(<EditorModeSwitch />)
  expect(await screen.findByTestId('genetic-editor')).toHaveTextContent('ge-v1')
  expect(mockResolve).toHaveBeenCalledWith('toyo-bunko', 'toyo_urenja_tei', undefined, 'feat/trial')
})

it('file-per-book OCR repository: the OCR editor gets the book settings and the repository they came from', async () => {
  params = new URLSearchParams({ gh_owner: 'Toyo-Bunko', gh_repo: 'toyo_urenja_tei', gh_path: 'docs/001-01.xml', gh_branch: 'books-list' })
  mockResolve.mockResolvedValue({ mode: 'ocr', source: 'file', books: { layout: 'file-per-book', dir: 'docs', index: 'books-index.json' } })
  render(<EditorModeSwitch />)
  const editor = await screen.findByTestId('ocr-editor')
  expect(JSON.parse(editor.dataset.books!)).toEqual({
    repoKey: 'toyo-bunko/toyo_urenja_tei@books-list',
    config: { layout: 'file-per-book', dir: 'docs', index: 'books-index.json' },
  })
})

it('signed out: no book settings reach the OCR editor', async () => {
  params = ghFile('o', 'r')
  signedIn('unauthenticated')
  render(<EditorModeSwitch />)
  expect((await screen.findByTestId('ocr-editor')).dataset.books).toBe('null')
})
