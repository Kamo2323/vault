import { githubFullName, detectPlatform } from '../contracts'
import { assertPublicUrl, fetchPublic } from '../network'
import { xStatusId } from '../../../web/src/lib/shared/match-keys'
export function httpUrl(raw: string): URL {
  if (/^blob:/i.test(raw.trim())) throw new Error("That's a browser-only address. Send the post link instead.")
  const url = new URL(raw.startsWith('http') ? raw : `https://${raw}`)
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) throw new Error('Send a public http or https link.')
  return url
}
export async function classify(raw: string, guard = assertPublicUrl, opts: { note?: string } = {}): Promise<'github'|'x'|'reel'|'video'|'image'|'website'> {
  const url = httpUrl(raw).href
  await guard(url)
  if (githubFullName(url)) return 'github'
  const parsed = new URL(url); const host = parsed.hostname.replace(/^www\./, '')
  if (xStatusId(url) || (['x.com','twitter.com'].includes(host) && /^\/i\/article\/\d+\/?$/.test(parsed.pathname))) return 'x'
  const platform = detectPlatform(url)
  const reel = ['tiktok','instagram'].includes(platform) || (platform === 'youtube' && /^\/shorts\//.test(parsed.pathname))
  if (reel) return /\b(just|only)?\s*save (the )?video\b|\bvideo only\b/i.test(opts.note ?? '') ? 'video' : 'reel'
  if ((platform === 'youtube' && (host === 'youtu.be' || parsed.pathname === '/watch')) || host === 'vimeo.com' || host === 'player.vimeo.com') return 'video'
  if (/\.(mp4|webm|mov|m4v)$/i.test(parsed.pathname)) return 'video'
    let response = await fetchPublic(url, { method: 'HEAD', signal: AbortSignal.timeout(15_000) }, guard)
    if (!response.ok || !response.headers.get('content-type')) { await response.body?.cancel(); response = await fetchPublic(url, { signal: AbortSignal.timeout(15_000) }, guard) }
    const image = response.ok && response.headers.get('content-type')?.toLowerCase().startsWith('image/')
    const video = response.ok && response.headers.get('content-type')?.toLowerCase().startsWith('video/')
    await response.body?.cancel()
    return video ? 'video' : image ? 'image' : /\bvideo\b/i.test(opts.note ?? '') ? 'video' : 'website'
}
