// Pure helpers shared by the web app, the helper and the MCP server.
// Match keys are how the vault knows two things are the same thing:
//   url:<normalized url>      any item with a source url
//   github:<owner>/<repo>     repos, skills and MCP servers that live on GitHub
//   skill:<name>              a Claude skill by its folder/frontmatter name
//   mcp:<name>                an MCP server by its name
//   npm:<package>             a package (often an MCP server)
// All keys are lower-case.

import type { Platform } from '../types'

const TRACKING_PARAMS = /^(utm_\w+|igsh|igshid|si|feature|ref|ref_src|s|t|fbclid|gclid|_r|is_from_webapp|sender_device)$/i

/** Canonical form of a URL for comparison. Returns '' for unparseable input. */
export function normalizeUrl(raw: string): string {
  let url: URL
  try {
    url = new URL(raw.trim().startsWith('http') ? raw.trim() : `https://${raw.trim()}`)
  } catch {
    return ''
  }
  const host = url.hostname.toLowerCase().replace(/^www\./, '').replace(/^m\./, '')
  const keep = new URLSearchParams()
  for (const [k, v] of url.searchParams) if (!TRACKING_PARAMS.test(k)) keep.append(k, v)
  // youtu.be/<id> -> youtube.com/watch?v=<id>
  if (host === 'youtu.be') return `youtube.com/watch?v=${url.pathname.slice(1)}`.toLowerCase()
  let path = url.pathname.replace(/\/+$/, '')
  if (host === 'github.com') path = path.replace(/\.git$/, '')
  const query = keep.toString()
  return `${host}${path}${query ? `?${query}` : ''}`.toLowerCase()
}

/** "owner/repo" for any github.com URL pointing at a repo (or inside it), else null. */
export function githubFullName(raw: string): string | null {
  const n = normalizeUrl(raw)
  const m = n.match(/^github\.com\/([a-z0-9-_.]+)\/([a-z0-9-_.]+)/)
  if (!m) return null
  const reserved = new Set(['orgs', 'topics', 'collections', 'features', 'marketplace', 'settings', 'sponsors', 'search', 'login'])
  if (reserved.has(m[1])) return null
  return `${m[1]}/${m[2]}`
}

export function detectPlatform(raw: string): Platform {
  const n = normalizeUrl(raw)
  if (n.startsWith('tiktok.com') || n.startsWith('vm.tiktok.com')) return 'tiktok'
  if (n.startsWith('instagram.com')) return 'instagram'
  if (n.startsWith('youtube.com') || n.startsWith('youtu.be')) return 'youtube'
  if (n.startsWith('github.com') || n.startsWith('gist.github.com')) return 'github'
  if (/^(mobile\.)?(x|twitter|fxtwitter|vxtwitter|fixupx)\.com/.test(n)) return 'x'
  if (n === '') return 'other'
  return 'web'
}

const X_HOST = /^(?:www\.|mobile\.)?(?:x|twitter|fxtwitter|vxtwitter|fixupx)\.com$/i

/** Status id of an X post link (x.com, twitter.com, mobile.twitter.com and the fx/vx mirrors):
 *  /<user>/status/<id>, /i/status/<id>, /i/web/status/<id>. Null for anything else. */
export function xStatusId(raw: string): string | null {
  let url: URL
  try {
    url = new URL(/^https?:\/\//i.test(raw.trim()) ? raw.trim() : `https://${raw.trim()}`)
  } catch {
    return null
  }
  if (!X_HOST.test(url.hostname)) return null
  const m = url.pathname.match(/^\/(?:[A-Za-z0-9_]{1,15}|i|i\/web)\/status(?:es)?\/(\d{1,25})(?:\/|$)/)
  return m ? m[1] : null
}

/** YouTube video id from watch, youtu.be, shorts, embed and live links. */
export function youtubeId(raw: string): string | null {
  let url: URL
  try {
    url = new URL(/^https?:\/\//i.test(raw.trim()) ? raw.trim() : `https://${raw.trim()}`)
  } catch {
    return null
  }
  const host = url.hostname.replace(/^(www|m|music)\./, '')
  let id: string | null = null
  if (host === 'youtu.be') id = url.pathname.split('/')[1] ?? null
  else if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
    id = url.searchParams.get('v') ?? url.pathname.match(/^\/(?:shorts|embed|live|v)\/([^/?#]+)/)?.[1] ?? null
  }
  return id && /^[A-Za-z0-9_-]{6,20}$/.test(id) ? id : null
}

export interface MatchKeyInput {
  source_url?: string | null
  github_full_name?: string | null
  skill_name?: string | null
  mcp_name?: string | null
  npm_package?: string | null
}

/** All identity keys for an item, lower-case, de-duplicated. */
export function matchKeysFor(input: MatchKeyInput): string[] {
  const keys = new Set<string>()
  if (input.source_url) {
    const n = normalizeUrl(input.source_url)
    if (n) keys.add(`url:${n}`)
    const gh = githubFullName(input.source_url)
    if (gh) keys.add(`github:${gh}`)
    const x = xStatusId(input.source_url)
    if (x) keys.add(`x:${x}`)
    const yt = youtubeId(input.source_url)
    if (yt) keys.add(`youtube:${yt.toLowerCase()}`)
  }
  if (input.github_full_name) keys.add(`github:${input.github_full_name.toLowerCase()}`)
  if (input.skill_name) keys.add(`skill:${slugName(input.skill_name)}`)
  if (input.mcp_name) keys.add(`mcp:${slugName(input.mcp_name)}`)
  if (input.npm_package) keys.add(`npm:${input.npm_package.toLowerCase()}`)
  return [...keys]
}

/** "Excalidraw Diagram" / "excalidraw_diagram" -> "excalidraw-diagram". */
export function slugName(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

/** First http(s) URL in free text, or null. */
export function firstUrl(text: string): string | null {
  // Bare domains count only with a common web TLD, so "node.js" in a question is not a link.
  const m =
    text.match(/https?:\/\/[^\s<>"')]+/i) ??
    text.match(
      /\b(?:www\.)?[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:com|io|dev|app|ai|co|net|org|sh|so|xyz|me|gg|design|studio|site|page|tv|be|uk|link)(?:\/[^\s<>"')]*)?/i,
    )
  return m ? m[0].replace(/[.,;:!?]+$/, '') : null
}
