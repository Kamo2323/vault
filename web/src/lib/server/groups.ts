// Image groups: an image item with meta.member_ids stands for several images. Members carry
// meta.group_id and are hidden from list grids. Images always stay when a group goes away.
import { z } from 'zod'
import type { Item } from '../types'
import { getDb } from './db'
import { getItem, getItemsByIds, insertItem, updateItem } from './items'
import { HttpError } from './http'

export const MIN_MEMBERS = 2
export const MAX_MEMBERS = 60
export const isGroup = (item: Pick<Item, 'meta'>) => Array.isArray(item.meta.member_ids)

export const createGroupSchema = z.object({ title: z.string().trim().min(1).max(300), item_ids: z.array(z.string().min(1).max(200)).min(MIN_MEMBERS).max(MAX_MEMBERS) })
export const patchGroupSchema = z.object({
  title: z.string().trim().min(1).max(300).optional(),
  remove: z.array(z.string().min(1).max(200)).max(MAX_MEMBERS).optional(),
  add: z.array(z.string().min(1).max(200)).max(MAX_MEMBERS).optional(),
}).strict()

const plural = (n: number) => `${n} ${n === 1 ? 'image' : 'images'}`

/** Palette of a group: the first six unique colours across its members, in order. */
function mergedPalette(members: Item[]): string[] {
  const out: string[] = []
  for (const m of members) for (const c of m.meta.palette ?? []) if (!out.some(o => o.toLowerCase() === c.toLowerCase())) out.push(c)
  return out.slice(0, 6)
}

async function setGroupId(ids: string[], groupId: string | null) {
  if (!ids.length) return
  const db = await getDb()
  if (groupId) await db.query("UPDATE items SET meta = meta || jsonb_build_object('group_id', $1::text), updated_at = now() WHERE id = ANY($2::text[])", [groupId, ids])
  else await db.query("UPDATE items SET meta = meta - 'group_id', updated_at = now() WHERE id = ANY($1::text[])", [ids])
}

/** Recomputes cover, line and palette from the member list. */
async function refreshGroup(group: Item, memberIds: string[]): Promise<Item> {
  const members = await getItemsByIds(memberIds)
  const ids = members.map(m => m.id)
  const first = members[0]
  const meta = { ...group.meta, member_ids: ids, palette: mergedPalette(members), width: first?.meta.width, height: first?.meta.height }
  const handle = group.meta.from_post_id ? /^\d+ images? from (@.+)$/.exec(group.tagline)?.[1] : null
  const updated = await updateItem(group.id, { meta, cover_url: first?.cover_url ?? null, cover_alt: first?.cover_alt ?? '', tagline: handle ? `${plural(ids.length)} from ${handle}` : plural(ids.length) })
  return updated!
}

async function loadGroup(id: string): Promise<Item> {
  const group = await getItem(id)
  if (!group || !isGroup(group)) throw new HttpError(404, 'Group not found')
  return group
}

async function loadFreeImages(ids: string[]): Promise<Item[]> {
  const unique = [...new Set(ids)]
  const items = await getItemsByIds(unique)
  if (items.length !== unique.length) throw new HttpError(404, 'Image not found')
  for (const i of items) {
    if (i.world !== 'saved' || i.kind !== 'image') throw new HttpError(400, 'Only saved images can be grouped')
    if (isGroup(i)) throw new HttpError(400, 'A group cannot go inside another group')
    if (i.meta.group_id) throw new HttpError(409, `${i.title} is already in a group`)
  }
  return unique.map(id => items.find(i => i.id === id)!)
}

export async function createGroup(input: { title: string; item_ids: string[] }): Promise<Item> {
  const { title, item_ids } = createGroupSchema.parse(input)
  const members = await loadFreeImages(item_ids)
  if (members.length < MIN_MEMBERS) throw new HttpError(400, 'Pick at least two images')
  const first = members[0]
  const group = await insertItem('saved', {
    kind: 'image', title, tagline: plural(members.length), description: '', cover_url: first.cover_url, cover_alt: first.cover_alt,
    meta: { member_ids: members.map(m => m.id), palette: mergedPalette(members), width: first.meta.width, height: first.meta.height },
  })
  await setGroupId(members.map(m => m.id), group.id)
  return group
}

/** Takes the group away and frees its images (they stay and show on the grid again). */
export async function dissolveGroup(groupId: string): Promise<void> {
  const group = await loadGroup(groupId)
  await setGroupId(group.meta.member_ids ?? [], null)
  await (await getDb()).query('DELETE FROM items WHERE id = $1', [group.id])
}

/** Takes one image out of a group. Fewer than two left dissolves the group. Returns null then. */
export async function removeFromGroup(groupId: string, imageId: string, opts: { imageDeleted?: boolean } = {}): Promise<Item | null> {
  const group = await loadGroup(groupId)
  const ids = group.meta.member_ids ?? []
  if (!ids.includes(imageId)) throw new HttpError(404, 'That image is not in this group')
  const rest = ids.filter(id => id !== imageId)
  if (!opts.imageDeleted) await setGroupId([imageId], null)
  if (rest.length < MIN_MEMBERS) {
    await setGroupId(rest, null)
    await (await getDb()).query('DELETE FROM items WHERE id = $1', [group.id])
    return null
  }
  return refreshGroup(group, rest)
}

export async function addToGroup(groupId: string, imageIds: string[]): Promise<Item> {
  const group = await loadGroup(groupId)
  const fresh = await loadFreeImages(imageIds)
  const ids = [...(group.meta.member_ids ?? []), ...fresh.map(i => i.id)]
  if (ids.length > MAX_MEMBERS) throw new HttpError(400, `A group holds at most ${MAX_MEMBERS} images`)
  await setGroupId(fresh.map(i => i.id), group.id)
  return refreshGroup(group, ids)
}

export async function updateGroup(groupId: string, input: z.input<typeof patchGroupSchema>): Promise<Item | null> {
  const patch = patchGroupSchema.parse(input)
  let group: Item | null = await loadGroup(groupId)
  if (patch.title) group = await updateItem(group.id, { title: patch.title })
  if (patch.add?.length) group = await addToGroup(groupId, patch.add)
  for (const id of patch.remove ?? []) {
    if (!group) break
    group = await removeFromGroup(group.id, id)
  }
  return group
}

/** Called before an item is deleted: a group frees its images, a member leaves its group. */
export async function beforeItemDelete(item: Item): Promise<'dissolved' | 'handled' | 'plain'> {
  if (isGroup(item)) {
    await setGroupId(item.meta.member_ids ?? [], null)
    return 'dissolved'
  }
  if (item.meta.group_id) {
    const group = await getItem(item.meta.group_id)
    if (group && isGroup(group) && (group.meta.member_ids ?? []).includes(item.id)) {
      await removeFromGroup(group.id, item.id, { imageDeleted: true })
      return 'handled'
    }
  }
  return 'plain'
}
