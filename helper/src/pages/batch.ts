import path from 'node:path'
import { mkdir } from 'node:fs/promises'
import { z } from 'zod'
import { settings } from '../config'
import type { ScannedItem } from '../scan/common'
import { PageCache } from './cache'
import { pageHash, pageSchema, applyPage, repoPage, type PageRunner } from './repoPage'
import { skillPage } from './skillPage'
import { runResearch } from '../claude/research'
import { dataPrompt } from '../prompts'

export class SyncYieldError extends Error { constructor() { super('Sync yielded to a waiting job.') } }
export async function preparePages(items: ScannedItem[], cache: PageCache, run: PageRunner = runResearch, jobWaiting: () => Promise<boolean> = async () => false): Promise<ScannedItem[]> {
  const personal = items.filter(x => x.kind === 'repo' || x.meta.group?.startsWith('Your skills'))
  const missing: ScannedItem[] = []
  for (const item of personal) if (!pageSchema.safeParse(await cache.get(pageHash(item))).success) { await cache.invalidate(pageHash(item)); missing.push(item) }
  const schema = z.object({ pages: z.array(pageSchema.extend({ local_key: z.string() })) })
  const cwd = path.join(settings.workDir, 'claude'); await mkdir(cwd, { recursive: true })
  const yieldToJobs = async () => { if (await jobWaiting()) throw new SyncYieldError() }
  for (let i = 0; i < missing.length; i += 10) {
    await yieldToJobs()
    const batch = missing.slice(i,i+10)
    const evidence = batch.map(item => ({ local_key:item.local_key, title:item.title, location:item.meta.local_path ?? item.source_url, readme:item.source?.readme?.slice(0,9000), packageJson:item.source?.packageJson?.slice(0,2500), skillMd:item.source?.skillMd?.slice(0,9000), tree:item.source?.tree?.slice(0,80), commits:item.source?.commits }))
    let pages: z.infer<typeof schema>['pages'] = []
    try {
      console.log(`Writing reference batch ${Math.floor(i/10)+1}/${Math.ceil(missing.length/10)} (${batch.length} items)`)
      const result = await run({ cwd,tools:[],jsonSchema:z.toJSONSchema(schema),prompt:dataPrompt(`Write a concise factual one-page reference for EACH item in ${settings.owner.vaultName}. Do not guess missing facts. Plain English. Return JSON pages with the exact local_key. body_md sections: What it is; What it does (4-6 bullets); Built with; How to run it; Where it lives. tagline <=120 characters.`, { evidence }) })
      pages = schema.parse(result.json).pages
    } catch { console.warn('Page batch failed; retrying its items individually.') }
    for (const item of batch) {
      const found = pages.filter(p => p.local_key === item.local_key)
      if (found.length === 1) await cache.getOrCreate(pageHash(item), async () => pageSchema.parse(found[0]))
      else { await yieldToJobs(); await repoPage(item,cache,run) }
    }
  }
  const result = await Promise.all(items.map(async item => item.kind === 'skill' && !item.meta.group?.startsWith('Your skills') ? skillPage(item,cache) : applyPage(item,pageSchema.parse(await cache.get(pageHash(item))))))
  await cache.prune(personal.map(pageHash))
  return result
}
