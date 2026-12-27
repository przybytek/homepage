import type { Metadata } from 'next'
import './globals.css'
import Nav from '@/components/Nav'
import Footer from '@/components/Footer'
import VisitBeacon from '@/components/VisitBeacon'

export const metadata: Metadata = {
  title: { default: 'Przybytek', template: '%s | Przybytek' },
  description: 'Personal homepage of Przybytek — software engineer, photographer, builder.',
  metadataBase: new URL('https://przybytek.com'),
  openGraph: {
    siteName: 'Przybytek',
    locale: 'en_US',
    type: 'website',
  },
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="flex min-h-screen flex-col">
        <Nav />
        <main className="flex-1">{children}</main>
        <Footer />
        <VisitBeacon />
      </body>
    </html>
  )
}
