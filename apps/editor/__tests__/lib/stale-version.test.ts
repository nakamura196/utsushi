import { isMissingFileError, wouldLoseWork } from '@/lib/stale-version'

const fresh = async () => {
  vi.resetModules()
  return (await import('@/lib/stale-version')).recoverFromMissingFile
}
const setOnline = (value: boolean) => vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(value)

describe('stale version', () => {
  beforeEach(() => sessionStorage.clear())
  afterEach(() => vi.restoreAllMocks())

  it('knows the message of each browser, and no other error', () => {
    expect(isMissingFileError(new TypeError('Failed to fetch dynamically imported module: https://x/assets/Editor-1.js'))).toBe(true)
    expect(isMissingFileError(new TypeError('error loading dynamically imported module: https://x/assets/Editor-1.js'))).toBe(true)
    expect(isMissingFileError(new TypeError('Importing a module script failed.'))).toBe(true)
    expect(isMissingFileError(new TypeError('x is not a function'))).toBe(false)
    expect(isMissingFileError('Failed to fetch')).toBe(false)
  })

  it('reloads once from a version, and again from the next one', async () => {
    const reload = vi.fn()
    expect((await fresh())(reload, 'v1')).toBe(true)
    expect((await fresh())(reload, 'v1')).toBe(false)
    expect(reload).toHaveBeenCalledTimes(1)
    expect((await fresh())(reload, 'v2')).toBe(true)
    expect(reload).toHaveBeenCalledTimes(2)
  })

  it('does not start a second reload while the first is under way', async () => {
    const reload = vi.fn()
    const recover = await fresh()
    expect([recover(reload, 'v1'), recover(reload, 'v1')]).toEqual([true, true])
    expect(reload).toHaveBeenCalledTimes(1)
  })

  it('never reloads over unsaved work, and may still reload once it is saved', async () => {
    const reload = vi.fn()
    const unsaved = (e: Event) => e.preventDefault()
    window.addEventListener('beforeunload', unsaved)
    expect(wouldLoseWork()).toBe(true)
    expect((await fresh())(reload, 'v1')).toBe(false)
    window.removeEventListener('beforeunload', unsaved)
    expect(wouldLoseWork()).toBe(false)
    expect(reload).not.toHaveBeenCalled()
    expect((await fresh())(reload, 'v1')).toBe(true)
  })

  it('does not reload offline', async () => {
    const reload = vi.fn()
    setOnline(false)
    expect((await fresh())(reload, 'v1')).toBe(false)
    expect(reload).not.toHaveBeenCalled()
  })

  it('does not reload when it cannot record that it did', async () => {
    const reload = vi.fn()
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('denied')
    })
    expect((await fresh())(reload, 'v1')).toBe(false)
    expect(reload).not.toHaveBeenCalled()
  })
})
