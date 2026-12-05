// Reels (Instagram, TikTok, YouTube Shorts) are saved as links: the page's own metadata
// (title, description, thumbnail) plus a light research run. No download, no transcript.
import path from 'node:path'
import { fetchPublic, type assertPublicUrl } from '../network'
import { downloadImage } from './image'

export interface ReelInfo { title: string; description: string; creator?: string; poster?: string }
const META_CAP = 1024 * 1024

function decode(text: string): string {
  return text.replace(/&(?:#(\d+)|#x([0-9a-f]+)|(amp|lt|gt|quot|apos|#39));/gi, (_, dec, hex, name) =>
    dec ? String.fromCodePoint(Number(dec)) : hex ? String.fromCodePoint(parseInt(hex, 16)) : ({ amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", '#39': "'" } as Record<string, string>)[name.toLowerCase()] ?? _)
}
/** Reads og:/twitter: meta tags and <title> from page HTML. */
export function pageMeta(html: string): Record<string, string> {
  const meta: Record<string, string> = {}
  for (const tag of html.match(/<meta\b[^>]*>/gi) ?? []) {
    const key = tag.match(/\b(?:property|name)\s*=\s*["']([^"']+)["']/i)?.[1]?.toLowerCase()
    const content = tag.match(/\bcontent\s*=\s*"([^"]*)"|\bcontent\s*=\s*'([^']*)'/i)
    if (key && content && !(key in meta)) meta[key] = decode(content[1] ?? content[2] ?? '').trim()
  }
  const title = html.match(/<title[^>]*>([^<]*)<\/title>/i)?.[1]
  if (title && !meta.title) meta.title = decode(title).trim()
  return meta
}
export function creatorFromUrl(url: string): string | undefined {
  try { return new URL(url).pathname.match(/\/@([^/]+)/)?.[1] } catch { return undefined }
}
/** Best effort: a page that blocks bots still yields a link-only reel. Never throws for network trouble. */
export async function reelInfo(url: string, dir: string, opts: { signal?: AbortSignal; fetcher?: typeof fetchPublic; guard?: typeof assertPublicUrl; image?: typeof downloadImage } = {}): Promise<ReelInfo> {
  let meta: Record<string, string> = {}
  try {
    const response = await (opts.fetcher ?? fetchPublic)(url, { headers: { 'user-agent': 'Mozilla/5.0 (compatible; vault-helper)', accept: 'text/html' }, signal: AbortSignal.any([AbortSignal.timeout(20_000), ...(opts.signal ? [opts.signal] : [])]) }, opts.guard)
    if (response.ok && /html/i.test(response.headers.get('content-type') ?? '')) {
      const reader = response.body?.getReader(); const chunks: Uint8Array[] = []; let size = 0
      try { while (reader && size < META_CAP) { const next = await reader.read(); if (next.done) break; chunks.push(next.value); size += next.value.byteLength } }
      finally { await reader?.cancel().catch(() => {}) }
      meta = pageMeta(Buffer.concat(chunks).toString('utf8'))
    } else await response.body?.cancel()
  } catch { if (opts.signal?.aborted) throw new Error('Job timed out.') }
  let poster: string | undefined
  const thumbnail = meta['og:image'] || meta['twitter:image']
  if (thumbnail) {
    try { poster = (await (opts.image ?? downloadImage)(new URL(thumbnail, url).href, path.join(dir, 'reel-poster'), { signal: opts.signal, guard: opts.guard }))?.file }
    catch { if (opts.signal?.aborted) throw new Error('Job timed out.') }
  }
  return {
    title: (meta['og:title'] || meta['twitter:title'] || meta.title || '').slice(0, 500),
    description: (meta['og:description'] || meta['twitter:description'] || meta.description || '').slice(0, 5000),
    creator: creatorFromUrl(url) ?? meta['twitter:creator']?.replace(/^@/, ''),
    poster,
  }
}
