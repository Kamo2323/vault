// "Copy for Claude": turns vault items into a markdown block an AI agent can
// use directly. Shared by the web app (copy buttons) and the MCP server.

import type { Item } from '../types'
import { KIND_LABEL } from '../types'
import { OWNER } from './owner-client'

function line(label: string, value: string | undefined | null) {
  return value ? `- ${label}: ${value}\n` : ''
}

const abs = (url: string | null | undefined, siteUrl: string) => (url ? (url.startsWith('http') ? url : `${siteUrl}${url}`) : '')

/** The playable or embeddable address of a video item, for Claude. */
function videoAddress(item: Item): string {
  const v = item.meta.video
  if (!v) return item.source_url ?? ''
  if (v.src) return v.src
  if (v.embed?.provider === 'youtube') return `https://www.youtube.com/watch?v=${v.embed.id}`
  if (v.embed?.provider === 'vimeo') return `https://vimeo.com/${v.embed.id}`
  return v.page_url ?? item.source_url ?? ''
}

function clock(seconds: number | undefined): string {
  if (!seconds || seconds < 0) return ''
  return `${Math.floor(seconds / 60)}:${String(Math.round(seconds % 60)).padStart(2, '0')}`
}

/**
 * One item as a self-contained markdown section. `siteUrl` makes cover links absolute.
 * `members`: for an image group, its images (every one is listed as a reference image).
 */
export function itemToClaudeMarkdown(item: Item, siteUrl = '', members: Item[] = []): string {
  const where = item.world === 'mine' ? 'installed on my computer' : 'saved, not installed yet'
  const cover = abs(item.cover_url, siteUrl)
  const isGroup = Array.isArray(item.meta.member_ids)
  const kindWord = isGroup ? 'image group' : KIND_LABEL[item.kind].one.toLowerCase()
  let md = `### ${item.title} (${kindWord}, ${where})\n`
  md += `${item.tagline}\n\n`
  const x = item.meta.x
  if (x) {
    md += line('Author', `${x.author_name} (@${x.handle})`)
    md += line('Posted', x.posted_at)
    if (x.article) {
      md += line('Article', x.article.title)
      if (!x.article.complete) md += '- The full article text was not available, only a preview.\n'
    }
    const text = x.article?.text || x.text
    if (text) md += `\nPost text:\n\n${text.replace(/^/gm, '> ')}\n\n`
  }
  if (item.description) md += `${item.description}\n\n`
  md += line('Source', item.source_url)
  if (item.kind === 'video') {
    md += line('Video', videoAddress(item))
    md += line('Page', item.meta.video?.page_url)
    md += line('Length', clock(item.meta.video?.duration_s))
  }
  md += line('Local folder', item.meta.local_path)
  md += line('GitHub', item.meta.github?.url)
  md += line('Group', item.meta.group)
  md += line('Stack', item.meta.stack?.join(', '))
  md += line('Palette', item.meta.palette?.join(' '))
  md += line('Fonts', item.meta.fonts?.join(', '))
  md += line('Why it looks good', item.meta.layout_notes)
  md += line('What the reel says', item.meta.transcript_summary)
  md += line('My note', item.note)
  md += line('Labels', item.labels.join(', '))
  md += line('Tags', item.tags.join(', '))
  if (isGroup && members.length) {
    md += `- Images in this set (${members.length}), one design system:\n`
    for (const m of members) md += `  - ${abs(m.cover_url, siteUrl) || m.title}${m.title ? ` (${m.title})` : ''}\n`
  } else {
    md += line(item.kind === 'video' ? 'Poster' : 'Image', cover)
  }
  if (item.meta.install_prompt && item.world === 'saved') md += `\nTo install:\n\n> ${item.meta.install_prompt.replace(/\n/g, '\n> ')}\n`
  return md.trimEnd() + '\n'
}

/** Several items under one heading, e.g. a whole page ("Saved websites"). `byId` resolves image-group members. `vaultName` defaults to the web app's config; the MCP server passes its own. */
export function itemsToClaudeMarkdown(heading: string, items: Item[], siteUrl = '', byId?: ReadonlyMap<string, Item>, vaultName = OWNER.vaultName): string {
  const intro = `## ${heading}\n\nFrom ${vaultName} (${items.length} item${items.length === 1 ? '' : 's'}). Use these as references or tools.\n\n`
  return (
    intro +
    items
      .map((i) => itemToClaudeMarkdown(i, siteUrl, (i.meta.member_ids ?? []).map((id) => byId?.get(id)).filter((m): m is Item => Boolean(m))))
      .join('\n')
  )
}
