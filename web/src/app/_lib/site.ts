import { headers } from 'next/headers'

/** This deployment's origin (for example "https://ana-vault.vercel.app"), for absolute links in Copy for Claude. */
export async function siteUrl(): Promise<string> {
  const h = await headers()
  const host = h.get('x-forwarded-host') ?? h.get('host')
  if (!host) return ''
  const proto = h.get('x-forwarded-proto') ?? (host.startsWith('localhost') || host.startsWith('127.') ? 'http' : 'https')
  return `${proto}://${host}`
}
