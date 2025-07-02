import './globals.css'
import type { Metadata } from 'next'
import NextAuthProvider from '@/components/providers/SessionProvider'
import { ThemeProvider } from '@/components/providers/ThemeProvider'

export const metadata: Metadata = {
  title: 'TEI/IIIF Editor',
  description: 'Edit TEI/XML zones with IIIF image viewer',
  metadataBase: new URL(process.env.NEXT_PUBLIC_BASE_URL || 'https://editor.example.com'),
  openGraph: {
    title: 'TEI/IIIF Editor',
    description: 'Edit TEI/XML zones with IIIF image viewer',
    siteName: 'TEI/IIIF Editor',
    locale: 'ja_JP',
    type: 'website',
    url: '/',
    images: [
      {
        url: '/og-image.webp',
        width: 1200,
        height: 630,
        alt: 'TEI/IIIF Editor',
      },
    ],
  },
  twitter: {
    card: 'summary',
    site: '@tei_iiif_editor',
    creator: '@tei_iiif_editor',
    title: 'TEI/IIIF Editor',
    description: 'Edit TEI/XML zones with IIIF image viewer',
    images: ['/og-image.webp'],
  },
}

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <html lang="ja" suppressHydrationWarning>
      <body>
        <ThemeProvider>
          <NextAuthProvider>
            {children}
          </NextAuthProvider>
        </ThemeProvider>
      </body>
    </html>
  )
}