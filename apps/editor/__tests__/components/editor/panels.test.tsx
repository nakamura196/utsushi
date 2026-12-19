import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { AccountPanel } from '@/components/editor/AccountPanel'
import { FilePanel } from '@/components/editor/FilePanel'
import { SettingsPanel } from '@/components/editor/SettingsPanel'
import { useTextView } from '@/lib/use-text-view'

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
    return <SettingsPanel layout="auto" onLayoutChange={vi.fn()} textView={useTextView()} />
  }
  beforeEach(() => localStorage.clear())

  it('shows the chosen text size and spacing, and keeps them', () => {
    const { unmount } = render(<Settings />)
    fireEvent.click(screen.getByRole('button', { name: 'sizeLargest' }))
    fireEvent.click(screen.getByRole('button', { name: 'spacingCompact' }))
    expect(screen.getByTestId('text-preview')).toHaveClass('text-2xl', 'leading-snug')
    unmount()
    render(<Settings />)
    expect(screen.getByTestId('text-preview')).toHaveClass('text-2xl', 'leading-snug')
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
