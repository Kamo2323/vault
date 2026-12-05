import { lookup } from 'node:dns/promises'
import { isIP } from 'node:net'
import ipaddr from 'ipaddr.js'

function publicAddress(address: string): boolean {
  try {
    let ip = ipaddr.parse(address)
    if (ip.kind() === 'ipv6' && (ip as ipaddr.IPv6).isIPv4MappedAddress()) ip = (ip as ipaddr.IPv6).toIPv4Address()
    // ipaddr classifies private, CGNAT, loopback, link-local, unspecified,
    // multicast, reserved and IPv6 transition ranges separately from unicast.
    return ip.range() === 'unicast'
  } catch { return false }
}
export async function assertPublicUrl(raw: string): Promise<URL> {
  let url: URL
  try { url = new URL(raw) } catch { throw new Error('Send a public http or https link.') }
  const host = url.hostname.replace(/^\[|\]$/g, '').replace(/\.$/, '').toLowerCase()
  if (!['http:','https:'].includes(url.protocol) || url.username || url.password || /(?:^|\.)(?:local|internal|localhost)$/.test(host)) throw new Error('Send a public http or https link.')
  const addresses = isIP(host) ? [{ address: host }] : await lookup(host, { all: true, verbatim: true })
  if (!addresses.length || addresses.some(x => !publicAddress(x.address))) throw new Error('This link points to a private or local network address.')
  return url
}
export async function fetchPublic(raw: string, init: RequestInit = {}, guard = assertPublicUrl): Promise<Response> {
  let url = raw
  for (let hop = 0; hop <= 5; hop++) {
    await guard(url)
    const response = await fetch(url, { ...init, redirect: 'manual' })
    if (![301,302,303,307,308].includes(response.status)) return response
    await response.body?.cancel()
    const next = response.headers.get('location')
    if (!next || hop === 5) throw new Error('This link has too many or invalid redirects.')
    url = new URL(next, url).href
  }
  throw new Error('Too many redirects.')
}
