import { z } from 'zod'
import type { Item, ItemMeta, Job, JobStep, NewItem } from '../types'
import { KINDS, KIND_LABEL, type Kind } from '../types'
import { matchKeysFor, xStatusId } from '../shared/match-keys'
import { normalizeLabels } from '../shared/labels'
import { getDb, newId } from './db'
import { findByMatchKeys, getItemsByIds } from './items'
import { rowToJob } from './chat'
import { HttpError, mutationVersion } from './http'
export { mutationVersion } from './http'

export const newItemSchema = z.object({
  kind: z.enum(KINDS as unknown as [Kind, ...Kind[]]),
  title: z.string().trim().min(1).max(500), tagline: z.string().max(2000), description: z.string().max(50000),
  body_md: z.string().max(500000).optional(), cover_url: z.string().max(4000).nullable().optional(), cover_alt: z.string().max(2000).optional(),
  source_url: z.string().max(4000).nullable().optional(), source_platform: z.enum(['tiktok', 'instagram', 'youtube', 'github', 'x', 'web', 'local', 'other']).nullable().optional(),
  note: z.string().max(10000).optional(), tags: z.array(z.string().max(200)).max(100).optional(), labels: z.array(z.string().max(200)).max(50).optional(),
  meta: z.record(z.string(), z.unknown()).optional(), match_keys: z.array(z.string().max(4000)).max(100).optional(),
})
export const stepsSchema = z.array(z.object({ label: z.string().min(1).max(2000), state: z.enum(['active', 'done', 'failed']) })).max(200)
export const completionSchema = z.preprocess(value => {
  if (value && typeof value === 'object' && 'status' in value && value.status === 'failed') return { ...value, items: undefined, linkItemIds: undefined }
  return value
}, z.object({ status: z.enum(['done', 'failed']), items: z.array(newItemSchema).max(250).optional(), linkItemIds: z.array(z.string().min(1).max(200)).max(500).optional(), answer_md: z.string().max(500000).optional(), error: z.string().max(10000).optional() }))
export interface CompletionInput { status: 'done' | 'failed'; items?: NewItem[]; linkItemIds?: string[]; answer_md?: string; error?: string }

export async function claimJob(): Promise<Job | null> {
  const db = await getDb()
  await db.query(`UPDATE jobs SET
    status = CASE WHEN claimed_at < now() - interval '2 hours' THEN 'failed' ELSE 'queued' END,
    error = CASE WHEN claimed_at < now() - interval '2 hours' THEN 'Timed out' ELSE error END,
    finished_at = CASE WHEN claimed_at < now() - interval '2 hours' THEN now() ELSE NULL END,
    claimed_at = CASE WHEN claimed_at < now() - interval '2 hours' THEN claimed_at ELSE NULL END
    WHERE status = 'running' AND claimed_at < now() - interval '15 minutes'`)
  const rows = await db.query(`UPDATE jobs SET status = 'running', claimed_at = now()
    WHERE id = (SELECT id FROM jobs WHERE status = 'queued' ORDER BY created_at, id FOR UPDATE SKIP LOCKED LIMIT 1) RETURNING *`)
  return rows[0] ? rowToJob(rows[0]) : null
}
export async function setSteps(id: string, steps: JobStep[]) {
  stepsSchema.parse(steps)
  const rows = await (await getDb()).query("UPDATE jobs SET steps = $1::jsonb, claimed_at = now() WHERE id = $2 AND status IN ('queued','running') RETURNING id", [JSON.stringify(steps), id])
  if (!rows.length) throw new HttpError(404, 'Active job not found')
}
type PendingItem = NewItem & { id: string; meta: ItemMeta; match_keys: string[] }
type ItemPatch = { id: string; meta: ItemMeta; match_keys?: string[] }

export async function completeJob(id: string, input: CompletionInput): Promise<Item[]> {
  for (let attempt = 0; attempt < 20; attempt++) {
    const result = await tryCompleteJob(id, input)
    if (result) return result
  }
  throw new HttpError(409, 'Vault changed during completion; retry this job')
}
async function tryCompleteJob(id: string, input: CompletionInput): Promise<Item[] | null> {
  input = completionSchema.parse(input)
  const version = await mutationVersion()
  const db = await getDb(), rows = await db.query('SELECT * FROM jobs WHERE id = $1', [id])
  if (!rows[0]) throw new HttpError(404, 'Job not found')
  const job = rowToJob(rows[0])
  if (job.status === 'done' || job.status === 'failed') return getItemsByIds(job.result_item_ids)
  const candidates = (input.items ?? []).map(i => ({ ...i, labels: normalizeLabels(i.labels ?? []), match_keys: [...new Set([...(i.match_keys ?? []).map(k => k.toLowerCase()), ...matchKeysFor({ source_url: i.source_url })])] }))
  // An X post that files a group: look the group up too, so a second send finds the first one
  const groupKey = candidates[0]?.kind === 'post' ? postGroupKey(candidates[0]) : null
  const existing = (await findByMatchKeys([...candidates.flatMap(i => i.match_keys), ...(groupKey ? [groupKey] : [])])).filter(i => !i.graduated_to)
  const linked = await getItemsByIds([...new Set(input.linkItemIds ?? [])])
  if (linked.length !== new Set(input.linkItemIds ?? []).size) throw new HttpError(404, 'Linked item not found')
  // Connected identity components handle A -> A+B -> B, including keys on existing items.
  const nodes = [...existing, ...candidates], parent = nodes.map((_, i) => i), byKey = new Map<string, number>()
  const root = (i: number): number => { while (parent[i] !== i) { parent[i] = parent[parent[i]]; i = parent[i] } return i }
  nodes.forEach((item, i) => item.match_keys.forEach(key => {
    const prior = byKey.get(key)
    if (prior === undefined) byKey.set(key, i)
    else parent[root(i)] = root(prior)
  }))
  const groups = new Map<number, number[]>()
  nodes.forEach((_, i) => { const key = root(i); groups.set(key, [...(groups.get(key) ?? []), i]) })
  const chosen = new Map<number, Item | PendingItem>(), pending: PendingItem[] = [], resolved: (Item | PendingItem)[] = []
  const patches = new Map<string, ItemPatch>()
  for (let i = 0; i < candidates.length; i++) {
    const key = root(existing.length + i)
    if (!chosen.has(key)) {
      const group = groups.get(key)!, old = group.find(n => n < existing.length)
      const keys = [...new Set(group.flatMap(n => nodes[n].match_keys))]
      if (old !== undefined) {
        const item = existing[old]
        chosen.set(key, item)
        patches.set(item.id, { id: item.id, meta: {}, match_keys: keys })
      } else {
        const item = { ...candidates[i], id: newId(), meta: { ...candidates[i].meta }, match_keys: keys }
        pending.push(item); chosen.set(key, item)
      }
    }
    resolved.push(chosen.get(key)!)
  }
  const all = [...new Map([...resolved, ...linked].map(i => [i.id, i])).values()]
  if (candidates[0]?.kind === 'reel' && all[0]?.kind === 'reel' && all.length > 1) {
    const reel = all[0]
    for (const item of all) {
      const patch = item.id === reel.id ? { found_item_ids: all.slice(1).map(i => i.id) } : { from_reel_id: reel.id }
      if (pending.includes(item as PendingItem)) item.meta = { ...item.meta, ...patch }
      else patches.set(item.id, { ...patches.get(item.id), id: item.id, meta: patch })
    }
  }
  let postLine: string | null = null, shown: (Item | PendingItem)[] = all
  if (input.status === 'done' && candidates[0]?.kind === 'post' && resolved[0]?.kind === 'post') {
    const linkedPost = linkPost(resolved, existing, groupKey, pending, patches)
    postLine = linkedPost.line
    shown = linkedPost.shown
  }
  const summary = input.status === 'failed' ? `The job failed. ${input.error || 'Please try again.'}` :
    postLine ?? (all.map(i => {
      const isNew = pending.some(p => p.id === i.id), world = 'world' in i ? i.world : 'saved'
      return isNew ? `Filed **${i.title}** in Saved › ${KIND_LABEL[i.kind].many}.` :
        world === 'mine' ? `You already have **${i.title}** in Mine › ${KIND_LABEL[i.kind].many}.` : `You already saved **${i.title}** in Saved › ${KIND_LABEL[i.kind].many}.`
    }).join('\n\n') || 'Done.')
  const answer = input.status === 'failed' ? summary : input.answer_md ?? summary
  // Every write belongs to one statement, including message completion; retries do not partially file items.
  const written = await db.query(`WITH guard AS (UPDATE helper_status SET version=version WHERE id=2 AND xmin::text=$8 RETURNING id),
    eligible AS MATERIALIZED (SELECT id FROM jobs WHERE id = $1 AND status IN ('queued','running') AND EXISTS (SELECT 1 FROM guard) FOR UPDATE),
    inserted AS (INSERT INTO items (id,world,kind,title,tagline,description,body_md,cover_url,cover_alt,source_url,source_platform,note,tags,meta,match_keys,labels)
      SELECT x.id,'saved',x.kind,x.title,x.tagline,x.description,coalesce(x.body_md,''),x.cover_url,coalesce(x.cover_alt,''),x.source_url,x.source_platform,coalesce(x.note,''),
        coalesce(x.tags,'{}'::text[]),coalesce(x.meta,'{}'::jsonb),x.match_keys,coalesce(x.labels,'{}'::text[])
      FROM jsonb_to_recordset($2::jsonb) AS x(id text,kind text,title text,tagline text,description text,body_md text,cover_url text,cover_alt text,source_url text,source_platform text,note text,tags text[],meta jsonb,match_keys text[],labels text[])
      WHERE EXISTS (SELECT 1 FROM eligible) RETURNING id),
    patched AS (UPDATE items i SET meta = i.meta || p.meta, match_keys=coalesce(p.match_keys,i.match_keys), updated_at = now()
      FROM jsonb_to_recordset($3::jsonb) AS p(id text,meta jsonb,match_keys text[]) WHERE i.id = p.id AND EXISTS (SELECT 1 FROM eligible) RETURNING i.id),
    finished AS (UPDATE jobs SET status = $4, result_item_ids = $5::text[], answer_md = $6, error = $7, finished_at = now()
      WHERE id IN (SELECT id FROM eligible) RETURNING id),
    messages_done AS (UPDATE messages SET body = $6 WHERE role = 'agent' AND job_id IN (SELECT id FROM finished) RETURNING id)
    SELECT EXISTS (SELECT 1 FROM guard) AS applied`,
    [id, JSON.stringify(pending), JSON.stringify([...patches.values()]), input.status, shown.map(i => i.id), answer, input.error ?? null, version])
  if (!written[0].applied) return null
  const result = await db.query('SELECT result_item_ids FROM jobs WHERE id = $1', [id])
  return getItemsByIds(result[0].result_item_ids as string[])
}

const postGroupKey = (post: { source_url?: string | null; meta?: ItemMeta }): string | null => {
  const id = post.meta?.x?.id ?? (post.source_url ? xStatusId(post.source_url) : null)
  return id ? `group:x:${id}` : null
}

/**
 * An X post and what was filed from it: the post lists its children, each child points back to it,
 * and two or more photos become one group item (members hidden from the grid behind it).
 * Everything lands in the same statement as the rest of the completion, and a repeat of the same
 * payload finds the existing items, so nothing is filed twice.
 */
function linkPost(resolved: (Item | PendingItem)[], existing: Item[], groupKey: string | null, pending: PendingItem[], patches: Map<string, ItemPatch>) {
  const post = resolved[0]
  const children = [...new Map(resolved.slice(1).filter(c => c.id !== post.id).map(c => [c.id, c])).values()]
  const isNew = (i: Item | PendingItem) => pending.includes(i as PendingItem)
  const setMeta = (item: Item | PendingItem, meta: ItemMeta) => {
    if (isNew(item)) item.meta = { ...item.meta, ...meta }
    else patches.set(item.id, { ...patches.get(item.id), id: item.id, meta: { ...patches.get(item.id)?.meta, ...meta } })
  }
  const oldGroup = groupKey ? existing.find(e => e.match_keys.includes(groupKey)) : undefined
  // An image that already sits in a different group stays where it is
  const photos = children.filter(c => c.kind === 'image' && !(c.meta.member_ids) && (!c.meta.group_id || c.meta.group_id === oldGroup?.id))
  const videos = children.filter(c => c.kind === 'video')
  let group: Item | PendingItem | undefined = oldGroup
  if (photos.length >= 2 && groupKey) {
    const handle = post.meta.x?.handle
    const first = photos[0]
    const palette: string[] = []
    for (const p of photos) for (const c of p.meta.palette ?? []) if (!palette.some(o => o.toLowerCase() === c.toLowerCase())) palette.push(c)
    const groupMeta: ItemMeta = { member_ids: photos.map(p => p.id), from_post_id: post.id, palette: palette.slice(0, 6), width: first.meta.width, height: first.meta.height }
    if (oldGroup) setMeta(oldGroup, groupMeta)
    else {
      group = { kind: 'image', title: post.title, tagline: `${photos.length} images${handle ? ` from @${handle}` : ''}`, description: post.tagline ?? '', cover_url: first.cover_url ?? null,
        cover_alt: first.cover_alt ?? '', id: newId(), meta: groupMeta, match_keys: [groupKey], labels: [] } as PendingItem
      pending.push(group as PendingItem)
    }
    for (const p of photos) setMeta(p, { group_id: group!.id })
  } else group = undefined
  setMeta(post, { found_item_ids: [...(group ? [group.id] : []), ...children.filter(c => !(group && photos.includes(c))).map(c => c.id), ...(group ? photos.map(p => p.id) : [])] })
  for (const c of children) setMeta(c, { from_post_id: post.id })
  const extras = [group ? `+${photos.length} images as a group` : photos.length ? `+${photos.length} image` : '', videos.length ? `+${videos.length} video` : ''].filter(Boolean)
  const where = `Saved › ${KIND_LABEL.post.many}`
  const line = isNew(post) ? `Filed **${post.title}** in ${where}${extras.length ? ` (${extras.join(', ')})` : ''}.` : `You already saved **${post.title}** in ${where}.`
  // The chat card shows the post, the group (or the lone photo) and the video, not every photo of a group
  const shown = [post, ...(group ? [group] : []), ...children.filter(c => !(group && photos.includes(c)))]
  return { line, shown }
}
