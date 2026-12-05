import { getDb } from '@/lib/server/db'
import { rowToItem } from '@/lib/server/items'
import type { Item, Kind, World } from '@/lib/types'

/** The newest item with a cover image for each kind in a world (lights the kind tiles). */
export async function kindCovers(world: World): Promise<Partial<Record<Kind, Item>>> {
  const db = await getDb()
  const rows = await db.query(
    `SELECT DISTINCT ON (kind) * FROM items
     WHERE world = $1 AND graduated_to IS NULL AND cover_url IS NOT NULL
     ORDER BY kind, created_at DESC`,
    [world],
  )
  const out: Partial<Record<Kind, Item>> = {}
  for (const row of rows) {
    const item = rowToItem(row)
    out[item.kind] = item
  }
  return out
}

/**
 * The first few names in each kind of a world, for the kind tiles: a tile for
 * Skills reads "meeting-notes, changelog, screenshot-review and 153 more" instead of being
 * an empty field. Your own skills lead; then the most recently touched.
 */
export async function kindNames(world: World, per = 3): Promise<Partial<Record<Kind, string[]>>> {
  const db = await getDb()
  const rows = await db.query<{ kind: Kind; title: string }>(
    `SELECT kind, title FROM (
       SELECT kind, title, row_number() OVER (
         PARTITION BY kind
         ORDER BY (meta->>'group' ILIKE 'your skills%') DESC NULLS LAST,
                  COALESCE(meta->>'last_commit_at', to_char(updated_at, 'YYYY-MM-DD"T"HH24:MI:SS')) DESC,
                  created_at DESC
       ) AS n
       FROM items WHERE world = $1 AND graduated_to IS NULL
     ) t WHERE n <= $2 ORDER BY kind, n`,
    [world, per],
  )
  const out: Partial<Record<Kind, string[]>> = {}
  for (const row of rows) (out[row.kind] ??= []).push(row.title)
  return out
}
