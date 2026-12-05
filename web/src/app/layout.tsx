import type { Metadata, Viewport } from 'next'
import { Geist, Geist_Mono } from 'next/font/google'
import { MotionProvider } from '@/components/motion/MotionProvider'
import './globals.css'
import { OWNER } from '@/lib/shared/owner-client'

const DESCRIPTION = OWNER.ownerName ? `Everything ${OWNER.ownerName} has, and everything saved for later.` : 'Everything you have, and everything you saved for later.'

// Geist for everything, Geist Mono for code, paths and install prompts. Both
// are variable fonts, self-hosted by next/font: no request leaves the site.
const geist = Geist({ subsets: ['latin'], variable: '--font-geist', display: 'swap' })
const geistMono = Geist_Mono({ subsets: ['latin'], variable: '--font-geist-mono', display: 'swap' })

export const metadata: Metadata = {
  title: { default: OWNER.vaultName, template: `%s · ${OWNER.vaultName}` },
  description: DESCRIPTION,
  applicationName: OWNER.vaultName,
  robots: { index: false, follow: false },
  icons: {
    icon: [{ url: '/icons/icon.svg', type: 'image/svg+xml' }, { url: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' }],
    apple: [{ url: '/icons/apple-touch-icon.png', sizes: '180x180' }],
  },
  appleWebApp: { capable: true, title: 'Vault', statusBarStyle: 'black-translucent' },
}

export const viewport: Viewport = {
  themeColor: '#050608',
  colorScheme: 'dark',
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-GB" className={`${geist.variable} ${geistMono.variable}`}>
      <body>
        <MotionProvider>{children}</MotionProvider>
      </body>
    </html>
  )
}
