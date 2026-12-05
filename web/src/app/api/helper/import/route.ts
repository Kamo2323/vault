// POST /api/helper/import: files ready-made Saved items from a catalog file (helper/src/cli/catalog.ts).
// Same bearer token and item validation as job completion. An item whose match keys hit any
// existing item is reported as "exists" and left alone, so re-running an import adds nothing.
// groups: image sets from the catalog. Only imported images (they carry meta.credit) are grouped:
// they join the group one of them is already in, or two or more free ones make a new group.
import { z } from 'zod'
import { newItemSchema } from '@/lib/server/jobs'
import { findByMatchKeys, getItemsByIds, insertItem, updateItem } from '@/lib/server/items'
import { addToGroup, createGroup, isGroup, MAX_MEMBERS, MIN_MEMBERS } from '@/lib/server/groups'
import { helperRoute } from '@/lib/server/helper-auth'
import { limitedJson, ok } from '@/lib/server/http'
import { matchKeysFor } from '@/lib/shared/match-keys'
import type { NewItem } from '@/lib/types'

export const maxDuration = 60
const importSchema = z.object({
  items: z.array(newItemSchema).max(50).default([]),
  groups: z.array(z.object({ title: z.string().trim().min(1).max(300), item_ids: z.array(z.string().min(1).max(200)).min(1).max(MAX_MEMBERS) })).max(50).default([]),
}).refine(body => body.items.length || body.groups.length, 'Nothing to import')

type GroupResult = { title: string; status: 'created' | 'extended' | 'unchanged'; id: string | null; size: number }

async function fileGroup(title: string, ids: string[]): Promise<GroupResult> {
  const members = (await getItemsByIds([...new Set(ids)])).filter(i => i.world === 'saved' && i.kind === 'image' && !isGroup(i) && i.meta.credit)
  const groupId = members.find(i => i.meta.group_id)?.meta.group_id
  const free = members.filter(i => !i.meta.group_id).map(i => i.id)
  if (groupId) {
    if (!free.length) return { title, status: 'unchanged', id: groupId, size: members.length }
    const group = await addToGroup(groupId, free)
    return { title, status: 'extended', id: group.id, size: group.meta.member_ids?.length ?? 0 }
  }
  if (free.length < MIN_MEMBERS) return { title, status: 'unchanged', id: null, size: free.length }
  const group = await createGroup({ title, item_ids: free })
  await updateItem(group.id, { meta: { ...group.meta, credit: members[0].meta.credit } })
  return { title, status: 'created', id: group.id, size: free.length }
}

export const POST = helperRoute(async req => {
  const { items, groups } = importSchema.parse(await limitedJson(req))
  const results: { status: 'created' | 'exists'; id: string; title: string }[] = []
  for (const raw of items) {
    const item = raw as NewItem
    const match_keys = [...new Set([...(item.match_keys ?? []), ...matchKeysFor({ source_url: item.source_url })].map(k => k.toLowerCase()))]
    const [existing] = await findByMatchKeys(match_keys)
    if (existing) { results.push({ status: 'exists', id: existing.graduated_to ?? existing.id, title: existing.title }); continue }
    const created = await insertItem('saved', { ...item, match_keys })
    results.push({ status: 'created', id: created.id, title: created.title })
  }
  const filedGroups: GroupResult[] = []
  for (const group of groups) filedGroups.push(await fileGroup(group.title, group.item_ids))
  return ok({ results, groups: filedGroups })
})
