import type { MetadataRoute } from 'next'
import { OWNER } from '@/lib/shared/owner-client'

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: OWNER.vaultName,
    short_name: 'Vault',
    description: OWNER.ownerName ? `Everything ${OWNER.ownerName} has, and everything saved for later.` : 'Everything you have, and everything you saved for later.',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    background_color: '#050608',
    theme_color: '#050608',
    icons: [
      { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
      { src: '/icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
      { src: '/icons/icon.svg', sizes: 'any', type: 'image/svg+xml' },
    ],
  }
}
