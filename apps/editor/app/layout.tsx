import './globals.css'
import type { Metadata } from 'next'
import NextAuthProvider from '@/components/providers/SessionProvider'
import { ThemeProvider } from '@/components/providers/ThemeProvider'

export const metadata: Metadata = {
  title: 'TEI/IIIF Editor',
  description: 'Edit TEI/XML zones with IIIF image viewer',
  metadataBase: new URL('https://editor.example.com'), // TODO: Update with actual domain
  openGraph: {
    title: 'TEI/IIIF Editor',
    description: 'Edit TEI/XML zones with IIIF image viewer',
    type: 'website',
    url: '/',
    images: [
      {
        url: '/og-image.png', // TODO: Add OG image
        width: 1200,
        height: 630,
        alt: 'TEI/IIIF Editor',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'TEI/IIIF Editor',
    description: 'Edit TEI/XML zones with IIIF image viewer',
    images: ['/og-image.png'], // TODO: Add OG image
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