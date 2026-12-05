import type { Item, Platform } from '@/lib/types'

const PLATFORM_LABEL: Record<Platform, string> = {
  tiktok: 'TikTok',
  instagram: 'Instagram',
  youtube: 'YouTube',
  github: 'GitHub',
  x: 'X',
  web: 'Web',
  local: 'This PC',
  other: 'Link',
}

export function hostOf(url: string | null | undefined): string {
  if (!url) return ''
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return ''
  }
}

/** The words on an item's source chip: "TikTok", "GitHub", or the site's host. */
export function sourceLabel(item: Pick<Item, 'source_platform' | 'source_url'>): string | null {
  const p = item.source_platform
  if (p === 'web' || (!p && item.source_url)) return hostOf(item.source_url) || 'Web'
  if (p) return PLATFORM_LABEL[p]
  return null
}

const UNITS: [Intl.RelativeTimeFormatUnit, number][] = [
  ['year', 365 * 24 * 3600],
  ['month', 30 * 24 * 3600],
  ['week', 7 * 24 * 3600],
  ['day', 24 * 3600],
  ['hour', 3600],
  ['minute', 60],
]

/** "2 days ago", "just now". */
export function timeAgo(iso: string | null | undefined, now = Date.now()): string {
  if (!iso) return ''
  const t = Date.parse(iso)
  if (Number.isNaN(t)) return ''
  const secs = Math.round((t - now) / 1000)
  const rtf = new Intl.RelativeTimeFormat('en', { numeric: 'auto' })
  for (const [unit, size] of UNITS) {
    if (Math.abs(secs) >= size) return rtf.format(Math.round(secs / size), unit)
  }
  return 'just now'
}

/** "13 Nov 2026". */
export function shortDate(iso: string | null | undefined): string {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
}

/** Width / height for an item's cover, used to lay out image-led rows. */
export function coverRatio(item: Item): number {
  const { width, height } = item.meta
  if (width && height) return Math.min(Math.max(width / height, 0.62), 1.9)
  switch (item.kind) {
    case 'website':
      return 1.6
    case 'image':
      return 1.25
    case 'reel':
      // Shorts, Reels and TikToks are 9:16
      return 0.5625
    default:
      // GitHub social cards and most README banners are 2:1
      return 2
  }
}

export function plural(n: number, one: string, many = `${one}s`) {
  return `${n} ${n === 1 ? one : many}`
}

/** "1:15", "12:03:09". Empty when unknown. */
export function clock(seconds: number | null | undefined): string {
  if (!seconds || seconds < 0 || !Number.isFinite(seconds)) return ''
  const total = Math.round(seconds)
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = String(total % 60).padStart(2, '0')
  return h ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`
}

/** Splits text into plain runs and http(s) links, so post text can show links without raw HTML. */
export function splitLinks(text: string): { text: string; href?: string }[] {
  const out: { text: string; href?: string }[] = []
  let last = 0
  for (const m of text.matchAll(/https?:\/\/[^\s<>"')]+/g)) {
    const url = m[0].replace(/[.,;:!?]+$/, '')
    if (m.index > last) out.push({ text: text.slice(last, m.index) })
    out.push({ text: url, href: url })
    last = m.index + url.length
  }
  if (last < text.length) out.push({ text: text.slice(last) })
  return out
}

/** The first few lines of the notebook with the Markdown marks stripped, plus a word count. */
export function notebookPreview(md: string, lines = 3): { names: string[]; words: number } {
  const plain = md
    .split('\n')
    .map((l) => l.replace(/^\s*(#{1,6}\s+|[-*+]\s+(\[[ xX]\]\s+)?|\d+\.\s+|>\s*)/, '').replace(/[*_`]/g, '').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').trim())
    .filter(Boolean)
  return { names: plain.slice(0, lines), words: md.trim() ? md.trim().split(/\s+/).length : 0 }
}
