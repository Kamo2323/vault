import type { Item, Job } from '../contracts'
import type { VaultApi } from '../api'
import { runResearch } from '../claude/research'
import { settings } from '../config'
import { ownerPossessive } from '../../../web/src/lib/shared/owner'
import { dataPrompt } from '../prompts'
export async function answerQuestion(job: Job, api: VaultApi, cwd: string, run: typeof runResearch = runResearch, signal?: AbortSignal): Promise<string> {
  const { items } = await api.get<{ items: Item[] }>('/items?limit=1000',signal)
  const snapshot = items.map(x => ({ id: x.id, world: x.world, kind: x.kind, title: x.title, tagline: x.tagline, tags: x.tags, group: x.meta.group, note: x.note, source_url: x.source_url }))
  const result = await run({ cwd, tools: [], signal, jobId: job.id, prompt: dataPrompt(`Answer ${ownerPossessive(settings.owner)} question using only this vault snapshot. If unknown, say so. Link relevant items as [Title](/item/<id>). Keep Mine and Saved distinct. Return markdown.`, { question: job.input_text, snapshot }) })
  return result.text
}
