import type { XPostMeta } from '../../../web/src/lib/types'
import { xStatusId } from '../../../web/src/lib/shared/match-keys'
import { fetchPublic } from '../network'
import { httpUrl } from './classify'

export interface XPost {
  meta: XPostMeta
  photos: { url: string; width?: number; height?: number }[]
  video: { url: string; thumbnail: string | null; width?: number; height?: number; duration_s?: number } | null
}
const unavailable = "Couldn't read that X post right now (the X mirror didn't answer). Try again later."
export async function fetchXPost(url: string, opts: { signal?: AbortSignal; fetcher?: typeof fetchPublic } = {}): Promise<XPost> {
  const parsed = httpUrl(url)
  const id = xStatusId(url) ?? (['x.com','twitter.com'].includes(parsed.hostname.replace(/^www\./,'')) ? parsed.pathname.match(/^\/i\/article\/(\d+)\/?$/)?.[1] : null)
  if (!id) throw new Error('Send an X post or article link.')
  try {
    const response = await (opts.fetcher ?? fetchPublic)(`https://api.fxtwitter.com/status/${id}`, { headers: { 'User-Agent': 'vault-helper/1.0' }, signal: AbortSignal.any([AbortSignal.timeout(20_000), ...(opts.signal ? [opts.signal] : [])]) })
    if (response.status === 404) { await response.body?.cancel(); throw new Error('That post is gone or private.') }
    if (!response.ok) { await response.body?.cancel(); throw new Error(unavailable) }
    const data = await response.json() as any
    if (data.code === 404) throw new Error('That post is gone or private.')
    const t = data.tweet
    if (!t || (data.code && data.code !== 200)) throw new Error(unavailable)
    const date = new Date(t.created_at ?? '')
    const meta: XPostMeta = { id: String(t.id ?? id), author_name: String(t.author?.name ?? ''), handle: String(t.author?.screen_name ?? '').replace(/^@/,''), avatar_url: t.author?.avatar_url ?? null, posted_at: Number.isFinite(date.getTime()) ? date.toISOString() : null, text: String(t.text ?? '') }
    if (t.article) {
      const a = t.article
      const full = a.text || a.content?.blocks?.map((b: any) => typeof b.text === 'string' ? b.text : '').filter(Boolean).join('\n\n')
      meta.article = { title: String(a.title ?? ''), text: String(full || a.preview_text || meta.text), complete: Boolean(full) }
    }
    const photos = (t.media?.photos ?? []).filter((p: any) => typeof p.url === 'string').map((p: any) => ({ url: p.url, width: p.width, height: p.height }))
    const v = t.media?.videos?.[0]
    let video: XPost['video'] = null
    if (v) {
      const variants = (v.variants ?? []).filter((x: any) => x.content_type === 'video/mp4' || /\.mp4(?:\?|$)/i.test(x.url ?? '')).sort((a: any,b: any) => (b.bitrate ?? 0) - (a.bitrate ?? 0))
      const src = variants[0]?.url ?? v.url
      if (typeof src === 'string') video = { url: src, thumbnail: v.thumbnail_url ?? null, width: v.width, height: v.height, duration_s: v.duration }
    }
    return { meta, photos, video }
  } catch (error) {
    if (error instanceof Error && error.message === 'That post is gone or private.') throw error
    throw new Error(unavailable)
  }
}
