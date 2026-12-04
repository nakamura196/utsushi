import { describe, expect, it } from 'vitest'
import { SAMPLE_REPOS, parseRepoInput, sampleHref } from '@/lib/sample-repos'
import { MODE_CATALOG } from '@/lib/editor-modes-catalog'

describe('parseRepoInput', () => {
  it('takes owner/repo and GitHub URLs', () => {
    expect(parseRepoInput(' nakamura196/utsushi ')).toEqual({ owner: 'nakamura196', repo: 'utsushi' })
    expect(parseRepoInput('https://github.com/o/r.git')).toEqual({ owner: 'o', repo: 'r' })
    expect(parseRepoInput('github.com/o/r/tree/main/docs')).toEqual({ owner: 'o', repo: 'r' })
    expect(parseRepoInput('https://github.com/o/r?tab=readme')).toEqual({ owner: 'o', repo: 'r' })
  })
  it('refuses anything else', () => {
    expect(parseRepoInput('')).toBeNull()
    expect(parseRepoInput('just-owner')).toBeNull()
    expect(parseRepoInput('-bad/r')).toBeNull()
    expect(parseRepoInput('o/..')).toBeNull()
    expect(parseRepoInput('o/r with space')).toBeNull()
  })
})

describe('SAMPLE_REPOS', () => {
  it('has one sample per mode in the catalog', () => {
    expect(SAMPLE_REPOS.map((s) => s.mode).sort()).toEqual(MODE_CATALOG.map((m) => m.id).sort())
  })

  it('all samples are folders of one repository', () => {
    expect(new Set(SAMPLE_REPOS.map((s) => `${s.owner}/${s.repo}`)).size).toBe(1)
    expect(new Set(SAMPLE_REPOS.map((s) => s.folder)).size).toBe(SAMPLE_REPOS.length)
  })

  it('opens the first file in the editor, or the book list of the folder', () => {
    expect(sampleHref({ mode: 'ocr', owner: 'o', repo: 'r', folder: 'ocr', file: 'ocr/a.xml' })).toBe(
      '/editor?gh_owner=o&gh_repo=r&gh_path=ocr%2Fa.xml',
    )
    expect(sampleHref({ mode: 'genetic', owner: 'o', repo: 'r', folder: 'genetic' })).toBe('/books?owner=o&repo=r&folder=genetic')
  })
})
