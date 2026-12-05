import { z } from 'zod'
import type { MineItemInput } from '../types'
import { detectPlatform, matchKeysFor } from '../shared/match-keys'
import { getDb, json, newId } from './db'
import { newItemSchema, mutationVersion } from './jobs'
import { HttpError } from './http'

export const syncSchema = z.object({ kind: z.enum(['skill', 'repo', 'mcp']), allowEmpty: z.boolean().optional(), items: z.array(newItemSchema.extend({
  kind: z.enum(['skill', 'repo', 'mcp']), local_key: z.string().min(1).max(1000), body_md: z.string().max(500000),
  cover_url: z.string().max(4000).nullable(), meta: z.record(z.string(), z.unknown()), match_keys: z.array(z.string().max(4000)).max(100),
})).max(2000) })

export async function syncMine(kind: 'skill' | 'repo' | 'mcp', items: MineItemInput[], allowEmpty = false): Promise<{ upserted: number; removed: number; graduated: { savedId: string; mineId: string }[] }> {
  syncSchema.parse({ kind, items, allowEmpty })
  if (!items.length && !allowEmpty) throw new HttpError(400, 'Empty sync requires allowEmpty: true')
  if (items.some(i => i.kind !== kind)) throw new HttpError(400, 'Every item must match the sync kind')
  if (new Set(items.map(i => i.local_key)).size !== items.length) throw new HttpError(400, 'Duplicate local_key in sync')
  for (let attempt = 0; attempt < 20; attempt++) {
    const result = await trySyncMine(kind, items)
    if (result) return result
  }
  throw new HttpError(409, 'Vault changed during sync; retry the scan')
}
async function trySyncMine(kind: 'skill' | 'repo' | 'mcp', items: MineItemInput[]) {
  const version = await mutationVersion()
  const db = await getDb()
  const collisions = await db.query("SELECT id FROM items WHERE local_key = ANY($1::text[]) AND (world <> 'mine' OR kind <> $2) LIMIT 1", [items.map(i => i.local_key), kind])
  if (collisions.length) throw new HttpError(400, 'local_key belongs to a different item kind')
  const payload = items.map(i => ({ ...i, id: newId(), source_platform: i.source_url ? detectPlatform(i.source_url) : 'local',
    match_keys: [...new Set([ ...i.match_keys.map(k => k.toLowerCase()), ...matchKeysFor({ source_url: i.source_url }) ])] }))
  const rows = await db.query(`WITH guard AS (UPDATE helper_status SET version=version WHERE id=2 AND xmin::text=$3 RETURNING id),
    input AS MATERIALIZED (
    SELECT * FROM jsonb_to_recordset($1::jsonb) AS x(id text,local_key text,kind text,title text,tagline text,description text,body_md text,cover_url text,cover_alt text,source_url text,source_platform text,tags text[],meta jsonb,match_keys text[])
    WHERE EXISTS (SELECT 1 FROM guard)),
    mapped AS MATERIALIZED (SELECT coalesce(old.id,x.id) AS mine_id, old.meta AS old_meta, x.* FROM input x LEFT JOIN items old ON old.local_key = x.local_key),
    matches AS MATERIALIZED (
      SELECT DISTINCT ON (s.id) s.id AS saved_id, m.mine_id, s.source_platform, s.source_url, s.created_at, s.note
      FROM items s JOIN mapped m ON s.match_keys && m.match_keys
      WHERE s.world = 'saved' AND s.kind = $2 AND s.graduated_to IS NULL ORDER BY s.id,m.local_key),
    upserted AS (
      INSERT INTO items (id,world,kind,title,tagline,description,body_md,cover_url,cover_alt,source_url,source_platform,tags,meta,match_keys,local_key)
      SELECT m.mine_id,'mine',m.kind,m.title,m.tagline,m.description,m.body_md,m.cover_url,coalesce(m.cover_alt,''),m.source_url,m.source_platform,coalesce(m.tags,'{}'::text[]),
        m.meta || CASE WHEN origin.saved_from IS NOT NULL THEN jsonb_build_object('saved_from',origin.saved_from) ELSE '{}'::jsonb END,
        m.match_keys,m.local_key
      FROM mapped m LEFT JOIN LATERAL (
        SELECT coalesce((SELECT jsonb_build_object('platform',s.source_platform,'url',s.source_url,'at',to_char(s.created_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),'note',s.note)
          FROM matches s WHERE s.mine_id = m.mine_id ORDER BY s.created_at,s.saved_id LIMIT 1),m.old_meta->'saved_from') AS saved_from) origin ON true
      ORDER BY m.local_key
      ON CONFLICT (local_key) DO UPDATE SET kind=excluded.kind,title=excluded.title,tagline=excluded.tagline,description=excluded.description,body_md=excluded.body_md,
        cover_url=excluded.cover_url,cover_alt=excluded.cover_alt,source_url=excluded.source_url,source_platform=excluded.source_platform,tags=excluded.tags,
        meta=excluded.meta,match_keys=excluded.match_keys,updated_at=now() RETURNING id),
    removed AS (DELETE FROM items i WHERE world='mine' AND kind=$2 AND EXISTS (SELECT 1 FROM guard) AND NOT EXISTS (SELECT 1 FROM input x WHERE x.local_key=i.local_key) RETURNING id),
    restored AS (UPDATE items SET graduated_to=NULL,updated_at=now() WHERE world='saved' AND graduated_to IN (SELECT id FROM removed) RETURNING id),
    graduated AS (UPDATE items i SET graduated_to=m.mine_id,updated_at=now() FROM matches m WHERE i.id=m.saved_id RETURNING i.id AS saved_id,m.mine_id)
    SELECT EXISTS (SELECT 1 FROM guard) AS applied,(SELECT count(*) FROM upserted) AS upserted,(SELECT count(*) FROM removed) AS removed,
      coalesce((SELECT jsonb_agg(jsonb_build_object('savedId',saved_id,'mineId',mine_id)) FROM graduated),'[]'::jsonb) AS graduated`, [JSON.stringify(payload), kind, version])
  if (!rows[0].applied) return null
  return { upserted: Number(rows[0].upserted), removed: Number(rows[0].removed), graduated: json<{ savedId: string; mineId: string }[]>(rows[0].graduated, []) }
}
