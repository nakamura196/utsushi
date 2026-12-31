import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { AccountPanel } from '@/components/editor/AccountPanel'
import { FilePanel } from '@/components/editor/FilePanel'
import { SettingsPanel } from '@/components/editor/SettingsPanel'
import { useTextView } from '@/lib/use-text-view'
import { useEditorView } from '@/lib/use-editor-view'

const setTheme = vi.fn()
const switchTo = vi.fn()
vi.mock('@/lib/session', () => ({ useSession: () => ({ data: null }), signOut: vi.fn() }))
vi.mock('@/components/providers/ThemeProvider', () => ({ useTheme: () => ({ resolvedTheme: 'light', setTheme }) }))
vi.mock('@/components/ui/LanguageSwitcher', () => ({
  languages: [{ code: 'en', name: 'English' }, { code: 'ja', name: '日本語' }],
  useSwitchLanguage: () => ({ currentLocale: 'ja', switchTo }),
}))
vi.mock('@/src/i18n/navigation', () => ({
  Link: ({ children, href }: { children: React.ReactNode; href: string }) => <a href={href}>{children}</a>,
}))

// use-intl is globally mocked to echo the key.
const file = (body: string, name = 'a.xml') => Object.assign(new File([body], name), { text: async () => body })
const choose = (f: File) => fireEvent.change(screen.getByTestId('xml-file-input'), { target: { files: [f] } })

describe('FilePanel', () => {
  it('only opens files while there is no document', () => {
    render(<FilePanel fileName={null} onDownload={vi.fn()} onOpen={vi.fn()} />)
    expect(screen.queryByTestId('download-xml')).toBeNull()
    expect(screen.getByTestId('xml-file-input')).toBeInTheDocument()
  })

  it('downloads, and saves elsewhere for signed-in users', () => {
    const onDownload = vi.fn()
    const onSaveAs = vi.fn()
    const { rerender } = render(<FilePanel fileName="a.xml" onDownload={onDownload} onOpen={vi.fn()} />)
    fireEvent.click(screen.getByTestId('download-xml'))
    expect(onDownload).toHaveBeenCalledTimes(1)
    expect(screen.queryByTestId('save-as')).toBeNull()
    rerender(<FilePanel fileName="a.xml" onDownload={onDownload} onSaveAs={onSaveAs} onOpen={vi.fn()} />)
    fireEvent.click(screen.getByTestId('save-as'))
    expect(onSaveAs).toHaveBeenCalledTimes(1)
  })

  it('replaces the open file apart from opening another one', async () => {
    const onOpen = vi.fn()
    const onReplace = vi.fn()
    render(<FilePanel fileName="a.xml" onDownload={vi.fn()} onOpen={onOpen} onReplace={onReplace} />)
    fireEvent.change(screen.getByTestId('replace-file-input'), { target: { files: [file('<TEI/>')] } })
    await waitFor(() => expect(onReplace).toHaveBeenCalledWith({ kind: 'xml', content: '<TEI/>', fileName: 'a.xml' }))
    expect(onOpen).not.toHaveBeenCalled()
  })

  it('opens a chosen file at once, and refuses one that is not TEI', async () => {
    const onOpen = vi.fn()
    render(<FilePanel fileName={null} onDownload={vi.fn()} onOpen={onOpen} />)
    choose(file('<html/>'))
    expect(await screen.findByRole('alert')).toHaveTextContent('notTEIDocument')
    expect(onOpen).not.toHaveBeenCalled()
    choose(file('<TEI/>'))
    await waitFor(() => expect(onOpen).toHaveBeenCalledWith({ kind: 'xml', content: '<TEI/>', fileName: 'a.xml' }))
    expect(screen.queryByRole('alert')).toBeNull()
  })
})

describe('SettingsPanel', () => {
  function Settings() {
    return <SettingsPanel layout="auto" onLayoutChange={vi.fn()} textView={useTextView()} view={useEditorView()} />
  }
  beforeEach(() => localStorage.clear())

  it('shows the chosen text size and spacing, and keeps them', () => {
    const { unmount } = render(<Settings />)
    fireEvent.click(screen.getByRole('button', { name: 'sizeLargest' }))
    fireEvent.click(screen.getByRole('button', { name: 'lineSpacing: spacingSmall' }))
    expect(screen.getByTestId('text-preview')).toHaveClass('text-2xl', 'leading-snug')
    unmount()
    render(<Settings />)
    expect(screen.getByTestId('text-preview')).toHaveClass('text-2xl', 'leading-snug')
  })

  it('orders the spacing like the text size, and keeps an old narrow choice', () => {
    localStorage.setItem('tei-editor-compact-lines', '1')
    render(<Settings />)
    const names = screen.getByRole('group', { name: 'lineSpacing' }).querySelectorAll('button')
    expect([...names].map((b) => b.textContent)).toEqual(['spacingSmall', 'spacingMedium', 'spacingLarge', 'spacingLargest'])
    expect(names[1]).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(names[2])
    expect(screen.getByTestId('text-preview')).toHaveClass('leading-normal')
  })

  it.each([['0', 1], ['1', 2], ['2', 3], [null, 3]])('keeps a choice made among three steps (%s)', (old, now) => {
    if (old) localStorage.setItem('tei-editor-line-spacing', old)
    render(<Settings />)
    const names = screen.getByRole('group', { name: 'lineSpacing' }).querySelectorAll('button')
    expect([...names].map((b) => b.getAttribute('aria-pressed') === 'true').indexOf(true)).toBe(now)
  })

  it('keeps whether the overview and the buttons on the image are shown', () => {
    const { unmount } = render(<Settings />)
    const hide = (name: string) => within(screen.getByRole('group', { name })).getByRole('button', { name: 'imagePartHidden' })
    fireEvent.click(hide('overview'))
    unmount()
    render(<Settings />)
    expect(hide('overview')).toHaveAttribute('aria-pressed', 'true')
    expect(hide('imageButtons')).toHaveAttribute('aria-pressed', 'false')
  })

  it('switches the theme and the language', () => {
    render(<Settings />)
    fireEvent.click(screen.getByRole('button', { name: 'themeDark' }))
    expect(setTheme).toHaveBeenCalledWith('dark')
    fireEvent.click(screen.getByRole('button', { name: 'English' }))
    expect(switchTo).toHaveBeenCalledWith('en')
  })
})

describe('AccountPanel', () => {
  it('warns before leaving a document with edits', () => {
    const onSignIn = vi.fn()
    const { rerender } = render(<AccountPanel losesEdits={false} onSignIn={onSignIn} />)
    expect(screen.queryByText('losesEdits')).toBeNull()
    rerender(<AccountPanel losesEdits onSignIn={onSignIn} />)
    expect(screen.getByText('losesEdits')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'signIn' }))
    expect(onSignIn).toHaveBeenCalledTimes(1)
  })
})
