// When the OCR editor offers the book status (docs/plans/ocr-books.md, Stage 2): only for a book file of a
// file-per-book repository, in the repository and branch the settings were read from.

import { bookStatusTarget, repoKey, type EditorBooks } from '@/lib/book-status-target'

const books: EditorBooks = {
  repoKey: repoKey('toyo-bunko', 'toyo_urenja_tei', 'books-list'),
  config: { layout: 'file-per-book', dir: 'docs', index: 'books-index.json' },
}
const file = (path: string, more: Partial<{ owner: string; repo: string; branch?: string }> = {}) => ({
  owner: 'toyo-bunko',
  repo: 'toyo_urenja_tei',
  branch: 'books-list',
  path,
  ...more,
})

it('a book file in the book folder', () => {
  expect(bookStatusTarget(books, file('docs/001-01.xml'))).toEqual({ dir: 'docs', index: 'books-index.json' })
  expect(bookStatusTarget(books, file('docs/001-01.xml', { owner: 'Toyo-Bunko' }))).not.toBeNull()
})

it('not offered elsewhere', () => {
  expect(bookStatusTarget(books, file('docs/proofread/020-01.xml'))).toBeNull()
  expect(bookStatusTarget(books, file('docs/001-01.xml', { branch: undefined }))).toBeNull() // main: other settings
  expect(bookStatusTarget(books, file('docs/001-01.xml', { repo: 'other' }))).toBeNull()
  expect(bookStatusTarget(books, null)).toBeNull()
  expect(bookStatusTarget(undefined, file('docs/001-01.xml'))).toBeNull()
  expect(bookStatusTarget({ ...books, config: null }, file('docs/001-01.xml'))).toBeNull()
  expect(bookStatusTarget({ ...books, config: { layout: 'folder-per-book', root: '' } }, file('docs/001-01.xml'))).toBeNull()
})
