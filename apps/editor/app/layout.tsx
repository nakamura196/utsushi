import './globals.css'
import type { Metadata } from 'next'
import { Noto_Sans_JP, Noto_Serif_JP } from 'next/font/google'
import NextAuthProvider from '@/components/providers/SessionProvider'
import { ThemeProvider } from '@/components/providers/ThemeProvider'
import { SnackbarProvider } from '@/contexts/SnackbarContext'

const notoSans = Noto_Sans_JP({
  variable: '--font-noto-sans',
  subsets: ['latin'],
  display: 'swap',
})

const notoSerif = Noto_Serif_JP({
  weight: ['400', '600', '700'],
  variable: '--font-noto-serif',
  subsets: ['latin'],
  display: 'swap',
})

const siteConfig = {
  title: 'TEI/OCR Editor',
  description: 'Edit TEI/XML zones with OCR image viewer',
  url: process.env.NEXT_PUBLIC_BASE_URL || 'https://tei-ocr-editor.vercel.app',
  ogImage: '/og-image.webp',
  twitter: {
    site: '@tei_ocr_editor',
    creator: '@tei_ocr_editor',
  },
}

export const metadata: Metadata = {
  title: siteConfig.title,
  description: siteConfig.description,
  metadataBase: new URL(siteConfig.url),
  icons: {
    icon: [
      { url: '/favicon.svg', type: 'image/svg+xml' },
    ],
    apple: '/apple-touch-icon.svg',
  },
  manifest: '/manifest.json',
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
    <html lang="ja" suppressHydrationWarning className={`${notoSans.variable} ${notoSerif.variable}`}>
      <body>
        <ThemeProvider>
          <NextAuthProvider>
            <SnackbarProvider>
              {children}
            </SnackbarProvider>
          </NextAuthProvider>
        </ThemeProvider>
      </body>
    </html>
  )
}