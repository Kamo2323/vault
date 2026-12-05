import { z } from 'zod'
import path from 'node:path'
import { mkdir } from 'node:fs/promises'
import { settings } from '../config'
import type { ScannedItem } from '../scan/common'
import { PageCache, contentHash } from './cache'
import { dataPrompt } from '../prompts'
import { frontmatter } from '../scan/frontmatter'

export const pageSchema = z.object({ tagline: z.string(), description: z.string(), body_md: z.string(), stack: z.array(z.string()), run_command: z.string() })
export type PageRunner = (opts: { prompt: string; cwd: string; tools: ('Read' | 'WebFetch' | 'WebSearch')[]; jsonSchema: object }) => Promise<{ json: unknown }>
const defaultRun: PageRunner = async opts => (await import('../claude/research')).runResearch(opts)
export function pageHash(item: ScannedItem): string {
  const s = item.source
  return contentHash({ local_key: item.local_key, ...(s?.skillMd !== undefined ? { skillMd: s.skillMd } : { readme: s?.readme, packageJson: s?.packageJson }) })
}
export function applyPage(item: ScannedItem, page: z.infer<typeof pageSchema>): ScannedItem {
  return { ...item, tagline: page.tagline.slice(0,300), description: page.description.slice(0,2000), body_md: page.body_md.slice(0,40000), meta: { ...item.meta, stack: page.stack.slice(0,12).map(x=>x.slice(0,60)), ...(page.run_command ? { run_command: page.run_command.slice(0,500) } : {}), content_hash: pageHash(item) } }
}
export function fallbackPage(item: ScannedItem) {
  const fm = item.source?.skillMd ? frontmatter(item.source.skillMd) : undefined
  const description = fm?.description || item.description || item.title
  const body = fm?.body || item.source?.readme || description
  return { tagline: (item.tagline || description).slice(0,300), description: description.slice(0,2000), body_md: `## What it is\n\n${description}\n\n## What it does\n\n${body}\n\n## Where it lives\n\n${item.meta.local_path ?? item.source_url ?? ''}`.slice(0,40000), stack: item.meta.stack ?? [], run_command: item.meta.run_command ?? '', _retryAfter: Date.now()+3_600_000 }
}
export async function repoPage(item: ScannedItem, cache: PageCache, run: PageRunner = defaultRun): Promise<ScannedItem> {
  const hash = pageHash(item)
  if(!pageSchema.safeParse(await cache.get(hash)).success) await cache.invalidate(hash)
  const page = await cache.getOrCreate(hash, async () => {
    try {
    const cwd = path.join(settings.workDir, 'claude'); await mkdir(cwd, { recursive: true })
    const result = await run({ cwd, tools: [], jsonSchema: z.toJSONSchema(pageSchema), prompt: dataPrompt(`Write a factual one-page reference for ${settings.owner.vaultName}. Do not guess missing facts. Plain English. Return JSON. body_md sections: What it is; What it does (4-6 bullets); Built with; How to run it; Where it lives. tagline <=120 characters.`, { title:item.title, location:item.meta.local_path ?? item.source_url ?? 'GitHub', evidence:JSON.stringify(item.source).slice(0,60_000) }) })
    return pageSchema.parse(result.json)
    } catch { console.warn(`Page generation failed for ${item.local_key}; using source text for one hour.`); return fallbackPage(item) }
  })
  return applyPage(item, page)
}
