import { getItemsByIds } from '@/lib/server/items'
import type { Item } from '@/lib/types'

/** Pages hand these to the cards as plain objects (they cross into client components). */
export interface Related {
  /** Image groups: group id -> its member images, in order. */
  members: Record<string, Item[]>
  /** X posts: post id -> what was filed from it (photos, group, video). */
  media: Record<string, Item[]>
  byId: Map<string, Item>
}

/** One query for everything the cards on a page need besides their own item. */
export async function loadRelated(items: Item[]): Promise<Related> {
  const ids = new Set<string>()
  for (const i of items) {
    for (const id of i.meta.member_ids ?? []) ids.add(id)
    if (i.kind === 'post') for (const id of i.meta.found_item_ids ?? []) ids.add(id)
  }
  const loaded = await getItemsByIds([...ids])
  const byId = new Map(loaded.map((i) => [i.id, i]))
  const pick = (list: string[] | undefined) => (list ?? []).map((id) => byId.get(id)).filter((x): x is Item => Boolean(x))
  const members: Record<string, Item[]> = {}
  const media: Record<string, Item[]> = {}
  for (const i of items) {
    if (i.meta.member_ids) members[i.id] = pick(i.meta.member_ids)
    if (i.kind === 'post') media[i.id] = pick(i.meta.found_item_ids)
  }
  return { members, media, byId }
}
