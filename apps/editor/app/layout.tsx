import './globals.css'
import type { Metadata } from 'next'
import NextAuthProvider from '@/components/providers/SessionProvider'
import { ThemeProvider } from '@/components/providers/ThemeProvider'

const siteConfig = {
  title: 'TEI/IIIF Editor',
  description: 'Edit TEI/XML zones with IIIF image viewer',
  url: process.env.NEXT_PUBLIC_BASE_URL || 'https://tei-iiif-editor.vercel.app',
  ogImage: '/og-image.webp',
  twitter: {
    site: '@tei_iiif_editor',
    creator: '@tei_iiif_editor',
  },
}

export const metadata: Metadata = {
  title: siteConfig.title,
  description: siteConfig.description,
  metadataBase: new URL(siteConfig.url),
  openGraph: {
    title: siteConfig.title,
    description: siteConfig.description,
    siteName: siteConfig.title,
    locale: 'ja_JP',
    type: 'website',
    url: '/',
    images: [
      {
        url: siteConfig.ogImage,
        width: 1200,
        height: 630,
        alt: siteConfig.title,
      },
    ],
  },
  twitter: {
    card: 'summary',
    site: siteConfig.twitter.site,
    creator: siteConfig.twitter.creator,
    title: siteConfig.title,
    description: siteConfig.description,
    images: [siteConfig.ogImage],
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