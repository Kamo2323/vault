import { frontmatter } from '../scan/frontmatter'
import type { ScannedItem } from '../scan/common'
import { PageCache, contentHash } from './cache'
import { repoPage, type PageRunner } from './repoPage'
export async function skillPage(item: ScannedItem, cache: PageCache, run?: PageRunner): Promise<ScannedItem> {
  if (item.meta.group?.startsWith('Your skills')) return repoPage(item, cache, run)
  const fm = frontmatter(item.source?.skillMd ?? '')
  const description = fm.description ?? item.description
  const trigger = description.match(/(?:use when|when the user|trigger|also use when)[\s\S]*/i)?.[0] ?? description
  return { ...item, tagline: description.split(/(?<=[.!?])\s/)[0].slice(0, 120), description, body_md: `## What it does\n\n${description}\n\n## When it kicks in\n\n${trigger}\n\n## Where it lives\n\n${item.meta.local_path ?? ''}\n\nSource: ${item.meta.group}`, meta: { ...item.meta, content_hash: contentHash(item.source?.skillMd) } }
}
