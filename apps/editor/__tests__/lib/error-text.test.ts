import { describe, expect, it } from 'vitest'
import ja from '@/messages/ja.json'
import en from '@/messages/en.json'
import { errorText } from '@/lib/error-text'
import { BookFormatError, parseBook } from '@/lib/books'
import { BookStoreError } from '@/lib/book-store'

// use-intl is stubbed in the app tests, so a minimal translator over the real Japanese messages.
const messages: Record<string, string> = ja.BookErrors
const tja = Object.assign(
  (key: string, values: Record<string, string | number> = {}) =>
    messages[key].replace(/\{(\w+)\}/g, (_, k: string) => String(values[k])),
  { has: (key: string) => key in messages },
)

describe('errorText', () => {
  it('shows a book error in the reader’s language', () => {
    const e = new BookFormatError('The manifest is not JSON', { key: 'manifestNotJson' })
    expect(errorText(e, tja)).toBe('マニフェストが JSON ではありません。')
  })

  it('fills in values', () => {
    const e = new BookStoreError('exists', 'x', { key: 'pagesExist', values: { names: 'a, b' } })
    expect(errorText(e, tja)).toBe('次のページは既にあります: a, b')
  })

  it('keeps the English message when there is no key', () => {
    expect(errorText(new Error('Network down'), tja)).toBe('Network down')
    expect(errorText('plain', tja)).toBe('plain')
  })

  it('book.json errors carry a key', () => {
    try {
      parseBook('{')
      throw new Error('should have thrown')
    } catch (e) {
      expect(errorText(e, tja)).toBe('book.json を JSON として読めません。')
    }
  })

  it('every key exists in both languages', () => {
    expect(Object.keys(en.BookErrors).sort()).toEqual(Object.keys(ja.BookErrors).sort())
  })
})
