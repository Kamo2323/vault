// Item queries. Read side is used by server components (web track) and API
// routes; write side by API routes (backend track). Pure SQL via db.ts.

import type { Counts, Item, ItemMeta, Kind, ListQuery, NewItem, World } from '../types'
import { getDb, iso, json, newId } from './db'
import { normalizeLabels } from '../shared/labels'

export function rowToItem(row: Record<string, unknown>): Item {
  return {
    id: String(row.id),
    world: row.world as World,
    kind: row.kind as Kind,
    title: String(row.title ?? ''),
    tagline: String(row.tagline ?? ''),
    description: String(row.description ?? ''),
    body_md: String(row.body_md ?? ''),
    cover_url: (row.cover_url as string | null) ?? null,
    cover_alt: String(row.cover_alt ?? ''),
    source_url: (row.source_url as string | null) ?? null,
    source_platform: (row.source_platform as Item['source_platform']) ?? null,
    note: String(row.note ?? ''),
    tags: (row.tags as string[] | null) ?? [],
    labels: (row.labels as string[] | null) ?? [],
    meta: json<ItemMeta>(row.meta, {}),
    match_keys: (row.match_keys as string[] | null) ?? [],
    local_key: (row.local_key as string | null) ?? null,
    graduated_to: (row.graduated_to as string | null) ?? null,
    created_at: iso(row.created_at),
    updated_at: iso(row.updated_at),
  }
}

/** Lists visible items. Saved items that graduated to Mine are excluded. */
export async function listItems(query: ListQuery = {}): Promise<Item[]> {
  const db = await getDb()
  const where: string[] = ['graduated_to IS NULL']
  const params: unknown[] = []
  const add = (clause: string, value: unknown) => {
    params.push(value)
    where.push(clause.replace('?', `$${params.length}`))
  }
  if (query.world) add('world = ?', query.world)
  if (query.kind) add('kind = ?', query.kind)
  if (query.group) add("meta->>'group' = ?", query.group)
  if (query.label && query.label.trim()) {
    add('EXISTS (SELECT 1 FROM unnest(labels) AS l WHERE lower(l) = lower(?))', query.label.trim())
  }
  // Images inside a group show through their group card, not on their own.
  if (!query.include_members) where.push("NOT (meta ? 'group_id')")
  if (query.q && query.q.trim()) {
    add(
      "(title || ' ' || tagline || ' ' || description || ' ' || note || ' ' || array_to_string(tags, ' ') || ' ' || array_to_string(labels, ' ') || ' ' || coalesce(meta->>'group','') || ' ' || coalesce(meta->'x'->>'text','') || ' ' || coalesce(meta->'x'->>'handle','')) ILIKE ?",
      `%${query.q.trim()}%`,
    )
  }
  const order =
    query.world === 'mine' && query.kind === 'repo'
      ? "ORDER BY meta->>'last_commit_at' DESC NULLS LAST, title ASC"
      : query.world === 'mine'
        ? "ORDER BY coalesce(meta->>'group','') = 'Your skills' DESC, meta->>'group' ASC NULLS FIRST, lower(title) ASC"
        : 'ORDER BY created_at DESC'
  const limit = Math.min(Math.max(query.limit ?? 500, 1), 1000)
  const offset = Math.max(query.offset ?? 0, 0)
  const rows = await db.query(
    `SELECT * FROM items WHERE ${where.join(' AND ')} ${order} LIMIT ${limit} OFFSET ${offset}`,
    params,
  )
  return rows.map(rowToItem)
}

export async function getItem(id: string): Promise<Item | null> {
  const db = await getDb()
  const rows = await db.query('SELECT * FROM items WHERE id = $1', [id])
  return rows[0] ? rowToItem(rows[0]) : null
}

export async function getItemsByIds(ids: string[]): Promise<Item[]> {
  if (ids.length === 0) return []
  const db = await getDb()
  const rows = await db.query('SELECT * FROM items WHERE id = ANY($1::text[])', [ids])
  const byId = new Map(rows.map((r) => [String(r.id), rowToItem(r)]))
  return ids.map((id) => byId.get(id)).filter((x): x is Item => Boolean(x))
}

/** Items (either world, graduated included) sharing any match key. Keys are compared lower-case. */
export async function findByMatchKeys(keys: string[]): Promise<Item[]> {
  const clean = [...new Set(keys.map((k) => k.toLowerCase()).filter(Boolean))]
  if (clean.length === 0) return []
  const db = await getDb()
  const rows = await db.query('SELECT * FROM items WHERE match_keys && $1::text[] ORDER BY world ASC, created_at ASC', [
    clean,
  ])
  return rows.map(rowToItem)
}

export async function getCounts(): Promise<Counts> {
  const db = await getDb()
  // Images count individual images: group cards are left out, their members are counted.
  const rows = await db.query<{ world: World; kind: Kind; n: number | string }>(
    "SELECT world, kind, count(*) AS n FROM items WHERE graduated_to IS NULL AND NOT (meta ? 'member_ids') GROUP BY world, kind",
  )
  const counts: Counts = {
    mine: { skill: 0, repo: 0, mcp: 0 },
    saved: { skill: 0, repo: 0, mcp: 0, website: 0, image: 0, reel: 0, post: 0, video: 0 },
  }
  for (const r of rows) {
    const n = Number(r.n)
    if (r.world === 'mine' && (r.kind === 'skill' || r.kind === 'repo' || r.kind === 'mcp')) counts.mine[r.kind] = n
    if (r.world === 'saved') counts.saved[r.kind] = n
  }
  return counts
}

/** Mine skill / mcp groups with counts, "Your skills" first. */
export async function listGroups(kind: 'skill' | 'mcp'): Promise<{ group: string; count: number }[]> {
  const db = await getDb()
  const rows = await db.query<{ g: string | null; n: number | string }>(
    `SELECT meta->>'group' AS g, count(*) AS n FROM items
     WHERE world = 'mine' AND kind = $1 AND graduated_to IS NULL
     GROUP BY meta->>'group'
     ORDER BY coalesce(meta->>'group','') = 'Your skills' DESC, meta->>'group' ASC`,
    [kind],
  )
  return rows.map((r) => ({ group: r.g ?? 'Other', count: Number(r.n) }))
}

/** His labels used in one world + kind, most used first (case-insensitive merge, the most
 *  common spelling wins). Group members are counted through their group. */
export async function listLabels(world: World, kind: Kind): Promise<{ label: string; count: number }[]> {
  const db = await getDb()
  const rows = await db.query<{ label: string; n: number | string }>(
    `SELECT l AS label, count(*) AS n FROM items, unnest(labels) AS l
     WHERE world = $1 AND kind = $2 AND graduated_to IS NULL AND NOT (meta ? 'group_id')
     GROUP BY l`,
    [world, kind],
  )
  const merged = new Map<string, { label: string; count: number; best: number }>()
  for (const r of rows) {
    const n = Number(r.n)
    const key = r.label.toLowerCase()
    const prev = merged.get(key)
    if (!prev) merged.set(key, { label: r.label, count: n, best: n })
    else {
      prev.count += n
      // Most used spelling wins; a tie goes to the one sorting first (capitals first), so it's stable.
      if (n > prev.best || (n === prev.best && r.label < prev.label)) Object.assign(prev, { label: r.label, best: n })
    }
  }
  return [...merged.values()]
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label))
    .map(({ label, count }) => ({ label, count }))
}

/** Newest saved items across every kind (home page). */
export async function recentSaved(limit = 12): Promise<Item[]> {
  return listItems({ world: 'saved', limit })
}

/** A few items worth showing beside this one: same reel, then same group/kind. */
export async function relatedItems(item: Item, limit = 6): Promise<Item[]> {
  const ids = new Set<string>([...(item.meta.found_item_ids ?? []), ...(item.meta.from_reel_id ? [item.meta.from_reel_id] : [])])
  ids.delete(item.id)
  const fromReel = await getItemsByIds([...ids])
  if (fromReel.length >= limit) return fromReel.slice(0, limit)
  const db = await getDb()
  const rows = await db.query(
    `SELECT * FROM items WHERE id <> $1 AND world = $2 AND kind = $3 AND graduated_to IS NULL
       AND ($4::text IS NULL OR meta->>'group' = $4)
     ORDER BY created_at DESC LIMIT $5`,
    [item.id, item.world, item.kind, item.meta.group ?? null, limit - fromReel.length],
  )
  const rest = rows.map(rowToItem).filter((r) => !ids.has(r.id))
  return [...fromReel, ...rest]
}

/** Creates an item. Saved items from the helper and seed data go through here. */
export async function insertItem(world: World, input: NewItem & { local_key?: string | null }): Promise<Item> {
  const db = await getDb()
  const rows = await db.query(
    `INSERT INTO items (id, world, kind, title, tagline, description, body_md, cover_url, cover_alt, source_url,
       source_platform, note, tags, meta, match_keys, local_key, labels)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13::text[],$14::jsonb,$15::text[],$16,$17::text[])
     RETURNING *`,
    [
      newId(),
      world,
      input.kind,
      input.title,
      input.tagline ?? '',
      input.description ?? '',
      input.body_md ?? '',
      input.cover_url ?? null,
      input.cover_alt ?? '',
      input.source_url ?? null,
      input.source_platform ?? null,
      input.note ?? '',
      input.tags ?? [],
      JSON.stringify(input.meta ?? {}),
      (input.match_keys ?? []).map((k) => k.toLowerCase()),
      input.local_key ?? null,
      normalizeLabels(input.labels ?? []),
    ],
  )
  return rowToItem(rows[0])
}

export type ItemPatch = Partial<
  Pick<Item, 'title' | 'tagline' | 'description' | 'body_md' | 'note' | 'tags' | 'labels' | 'cover_url' | 'cover_alt' | 'meta'>
>

/** Updates the given fields only. meta is replaced whole when given. */
export async function updateItem(id: string, patch: ItemPatch): Promise<Item | null> {
  const sets: string[] = []
  const params: unknown[] = []
  const set = (column: string, value: unknown, cast = '') => {
    params.push(value)
    sets.push(`${column} = $${params.length}${cast}`)
  }
  if (patch.title !== undefined) set('title', patch.title)
  if (patch.tagline !== undefined) set('tagline', patch.tagline)
  if (patch.description !== undefined) set('description', patch.description)
  if (patch.body_md !== undefined) set('body_md', patch.body_md)
  if (patch.note !== undefined) set('note', patch.note)
  if (patch.tags !== undefined) set('tags', patch.tags, '::text[]')
  if (patch.labels !== undefined) set('labels', normalizeLabels(patch.labels), '::text[]')
  if (patch.cover_url !== undefined) set('cover_url', patch.cover_url)
  if (patch.cover_alt !== undefined) set('cover_alt', patch.cover_alt)
  if (patch.meta !== undefined) set('meta', JSON.stringify(patch.meta), '::jsonb')
  if (sets.length === 0) return getItem(id)
  params.push(id)
  const db = await getDb()
  const rows = await db.query(
    `UPDATE items SET ${sets.join(', ')}, updated_at = now() WHERE id = $${params.length} RETURNING *`,
    params,
  )
  return rows[0] ? rowToItem(rows[0]) : null
}

export async function deleteItem(id: string): Promise<boolean> {
  const db = await getDb()
  const rows = await db.query('DELETE FROM items WHERE id = $1 RETURNING id', [id])
  return rows.length > 0
}
