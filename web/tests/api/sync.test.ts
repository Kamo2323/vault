import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { useTestDb, resetTestDb, getDb } from '@/lib/server/db'
import { insertItem, listItems, getItem, updateItem } from '@/lib/server/items'
import { syncMine } from '@/lib/server/sync'
import { POST } from '@/app/api/helper/sync/route'
import type { MineItemInput } from '@/lib/types'
import { base } from './fixtures'

beforeEach(async () => { await useTestDb(); vi.stubEnv('VAULT_HELPER_TOKEN', 'sync-secret'.padEnd(32, '-')) })
afterEach(() => { resetTestDb(); vi.unstubAllEnvs() })
function skill(key = 'x'): MineItemInput { return { kind: 'skill', local_key: 'skill:own:' + key, title: key, tagline: 'Skill', description: '', body_md: '', cover_url: null, meta: { group: 'Your skills' }, match_keys: ['skill:' + key] } }
it('first sync inserts, second sync updates in place preserving id, created_at and note', async () => {
  expect(await syncMine('skill', [skill()])).toEqual({ upserted: 1, removed: 0, graduated: [] })
  const original = (await listItems({ world: 'mine' }))[0]
  await updateItem(original.id, { note: 'Keep this' })
  await syncMine('skill', [{ ...skill(), title: 'Updated' }])
  const updated = (await listItems({ world: 'mine' }))[0]
  expect(updated).toMatchObject({ id: original.id, created_at: original.created_at, title: 'Updated', note: 'Keep this' })
})
it('items missing from next sync are removed, including seed fixtures and empty sync', async () => {
  await insertItem('mine', { kind: 'skill', title: 'Seed', tagline: '', description: '', local_key: 'seed:skill' })
  await syncMine('skill', [skill('x'), skill('y')])
  expect(await syncMine('skill', [skill('x')])).toMatchObject({ upserted: 1, removed: 1 })
  expect((await listItems({ world: 'mine' })).map(i => i.title)).toEqual(['x'])
  expect(await syncMine('skill', [], true)).toMatchObject({ upserted: 0, removed: 1 })
})
it('250 skills in one call through authenticated route', async () => {
  const items = Array.from({ length: 250 }, (_, i) => skill('n' + i))
  const res = await POST(new Request(base + '/api/helper/sync', { method: 'POST', headers: { authorization: 'Bearer ' + 'sync-secret'.padEnd(32, '-'), 'content-type': 'application/json' }, body: JSON.stringify({ kind: 'skill', items }) }))
  expect(res.status).toBe(200)
  expect(await res.json()).toMatchObject({ upserted: 250, removed: 0 })
  expect(await listItems({ world: 'mine' })).toHaveLength(250)
})
it('matching saved skill graduates, mine keeps saved_from across scans, saved hidden from lists', async () => {
  const saved = await insertItem('saved', { kind: 'skill', title: 'Saved X', tagline: '', description: '', source_platform: 'github', source_url: 'https://github.com/a/x', note: 'From a reel', match_keys: ['skill:x'] })
  const result = await syncMine('skill', [skill()])
  const mine = (await listItems({ world: 'mine' }))[0]
  expect(result.graduated).toEqual([{ savedId: saved.id, mineId: mine.id }])
  expect((await getItem(saved.id))?.graduated_to).toBe(mine.id)
  expect(mine.meta.saved_from).toEqual({ platform: 'github', url: 'https://github.com/a/x', at: saved.created_at, note: 'From a reel' })
  expect(await listItems({ world: 'saved' })).toHaveLength(0)
  await syncMine('skill', [skill()])
  expect((await getItem(mine.id))?.meta.saved_from).toEqual(mine.meta.saved_from)
})
it('concurrent initial syncs cannot graduate to a discarded proposed id', async () => {
  const saved = await insertItem('saved', { kind: 'skill', title: 'X', tagline: '', description: '', match_keys: ['skill:x'] })
  await Promise.all([syncMine('skill', [skill()]), syncMine('skill', [skill()])])
  const mine = (await listItems({ world: 'mine' }))[0]
  expect((await getItem(saved.id))?.graduated_to).toBe(mine.id)
  expect(mine.meta.saved_from).toBeTruthy()
})
it('saved website never graduates; repo sync does not touch skills', async () => {
  const saved = await insertItem('saved', { kind: 'website', title: 'Website', tagline: '', description: '', match_keys: ['skill:x'] })
  await syncMine('skill', [skill()])
  await syncMine('repo', [{ ...skill('repo'), kind: 'repo', local_key: 'repo:r' }])
  expect((await getItem(saved.id))?.graduated_to).toBeNull()
  expect((await listItems({ world: 'mine', kind: 'skill' }))).toHaveLength(1)
})
it('sync rejects wrong token, malformed and mixed-kind batches before writing', async () => {
  expect((await POST(new Request(base + '/api/helper/sync', { method: 'POST', body: '{}' }))).status).toBe(401)
  await expect(syncMine('repo', [skill()])).rejects.toThrow()
  await expect(syncMine('skill', [skill(), skill()])).rejects.toThrow()
  expect(await (await getDb()).query('SELECT id FROM items')).toHaveLength(0)
})
it('a repo sync cannot overwrite a skill with a colliding local_key', async () => {
  await syncMine('skill', [skill()])
  await expect(syncMine('repo', [{ ...skill(), kind: 'repo', title: 'Collision' }])).rejects.toThrow('local_key')
  expect((await listItems({ world: 'mine', kind: 'skill' }))[0].title).toBe('x')
})
