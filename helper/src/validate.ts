import type { Kind, NewItem, MineItemInput } from './contracts'
import { normalizeLabels } from '../../web/src/lib/shared/labels'

const text = (value: unknown, max: number) => typeof value === 'string' ? value.slice(0,max) : ''
const list = (value: unknown, count: number, max: number) => (Array.isArray(value) ? value : []).filter(x => typeof x === 'string').slice(0,count).map(x => text(x,max))
const fontNames = (value: unknown) => list(value,100,1000).flatMap(x=>x.split(',')).map(x=>x.replace(/["']/g,'').trim()).filter(x=>/^[\p{L}\p{N} _.-]+$/u.test(x)).slice(0,6).map(x=>x.slice(0,60))
export function httpField(value: unknown): string | null {
  if (typeof value !== 'string' || value.length > 4000) return null
  try { const u = new URL(value); return ['http:','https:'].includes(u.protocol) && !u.username && !u.password ? u.href : null } catch { return null }
}
export function installPrompt(kind: Kind, source: string | null, hint = ''): string {
  if (!['repo','skill','mcp'].includes(kind) || !source || !httpField(source) || !source.startsWith('https://') || /[\s<>"'`$;&|\\(){}\[\]!*?%^]/.test(source)) return ''
  const template = kind === 'mcp'
    ? `Install this from ${source}: add it as an MCP server to Claude Code, read its README, explain what it will change on my computer, and ask me before running any command.`
    : `Install this from ${source}: clone or download it, read its README, explain what it will change on my computer, and ask me before running any command.`
  if (template.length > 600) return ''
  const safe = hint && !/[\r\n;&|<>`$\\(){}\[\]!*?%^"']/.test(hint) ? hint.trim() : ''
  return (template + (safe ? `\nHint: ${safe}` : '')).slice(0,600)
}
export function sanitizeResearch(raw: any, capture: 'github'|'x'|'video'|'image'|'reel'|'website', extra = false) {
  const allowed: Kind[] = extra ? ['repo','skill','mcp','website'] : capture === 'github' ? ['repo','skill','mcp'] : capture === 'website' ? ['website','skill','mcp','repo'] : capture === 'x' ? ['post'] : [capture]
  const kind = allowed.includes(raw.kind) ? raw.kind as Kind : allowed[0]
  return { ...raw, kind, title: text(raw.title,200) || 'Untitled reference', tagline: text(raw.tagline,300), description: text(raw.description,2000), body_md: text(raw.body_md,40000), tags: list(raw.tags,12,40), palette: list(raw.palette,100,100).filter(x => /^#[0-9a-fA-F]{3,8}$/.test(x)).slice(0,6), fonts: fontNames(raw.fonts), source_url: httpField(raw.source_url), layout_notes: text(raw.layout_notes,1500), creator: text(raw.creator,200), transcript_summary: text(raw.transcript_summary,2000), skill_name: text(raw.skill_name,200), mcp_name: text(raw.mcp_name,200), npm_package: text(raw.npm_package,200), install_prompt: text(raw.install_prompt,600) }
}
export function sanitizeItem<T extends NewItem | MineItemInput>(raw: T): T & { meta: NonNullable<T['meta']> } {
  const data = sanitizeResearch(raw, 'website')
  const meta = { ...raw.meta }
  meta.palette = data.palette = list(meta.palette,100,100).filter(x => /^#[0-9a-fA-F]{3,8}$/.test(x)).slice(0,6)
  meta.fonts = fontNames(meta.fonts)
  if (meta.layout_notes) meta.layout_notes = text(meta.layout_notes,1500)
  if (meta.screenshot_mobile_url) meta.screenshot_mobile_url = httpField(meta.screenshot_mobile_url) ?? undefined
  if (meta.github && !httpField(meta.github.url)) delete meta.github
  if (meta.saved_from) meta.saved_from = { ...meta.saved_from, url: httpField(meta.saved_from.url) }
  if (meta.x) meta.x = { ...meta.x, avatar_url: httpField(meta.x.avatar_url) }
  if (meta.video) {
    const src = httpField(meta.video.src)
    meta.video = { ...meta.video, src: src?.startsWith('https://') ? src : null, page_url: httpField(meta.video.page_url) }
  }
  const prompt=installPrompt(raw.kind,data.source_url,meta.install_prompt)
  if(prompt) meta.install_prompt=prompt; else delete meta.install_prompt
  return { ...raw, title: data.title, tagline: data.tagline, description: data.description, body_md: data.body_md, tags: data.tags, labels: normalizeLabels('labels' in raw && Array.isArray(raw.labels) ? raw.labels : []), source_url: data.source_url, cover_url: httpField(raw.cover_url), cover_alt: text(raw.cover_alt,200), meta } as T & { meta: NonNullable<T['meta']> }
}
