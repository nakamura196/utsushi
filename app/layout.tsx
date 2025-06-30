import './globals.css'
import type { Metadata } from 'next'

export const metadata: Metadata = {
  title: 'TEI/IIIF Editor',
  description: 'Edit TEI/XML zones with IIIF image viewer',
}

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <html lang="ja">
      <body>{children}</body>
    </html>
  )
}