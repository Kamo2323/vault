import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { useTestDb, resetTestDb } from '@/lib/server/db'
import { getItem, insertItem, listItems } from '@/lib/server/items'
import { POST as importItems } from '@/app/api/helper/import/route'
import { request } from './fixtures'

const token = 'test-helper-secret'.padEnd(32, '-')
beforeEach(async () => { await useTestDb(); vi.stubEnv('VAULT_HELPER_TOKEN', token) })
afterEach(() => { resetTestDb(); vi.unstubAllEnvs() })
function helper(body: unknown, bearer = token) {
  const req = request('/api/helper/import', body)
  req.headers.set('authorization', 'Bearer ' + bearer)
  return req
}
const credit = { label: 'From a friend', url: 'https://x.example/friend' }
const site = { kind: 'website' as const, title: 'Linear', tagline: 'Issue tracking', description: 'Plans and tracks work.', source_url: 'https://linear.app/', source_platform: 'web' as const, cover_url: '/api/files/linear.jpg', labels: ['Web design'], meta: { credit, palette: ['#000000'] } }

it('files new items in Saved with their meta and match keys, and skips them on a second run', async () => {
  const first = await importItems(helper({ items: [site, { ...site, kind: 'repo', title: 'Servers', source_url: 'https://github.com/modelcontextprotocol/servers', meta: { credit } }] }))
  expect(first.status).toBe(200)
  const { results } = await first.json()
  expect(results.map((r: { status: string }) => r.status)).toEqual(['created', 'created'])
  const saved = await getItem(results[0].id)
  expect(saved).toMatchObject({ world: 'saved', kind: 'website', title: 'Linear', cover_url: '/api/files/linear.jpg', labels: ['Web design'], meta: { credit, palette: ['#000000'] } })
  expect(saved!.match_keys).toContain('url:linear.app')
  expect((await getItem(results[1].id))!.match_keys).toContain('github:modelcontextprotocol/servers')

  // Same addresses written differently still match.
  const again = await importItems(helper({ items: [{ ...site, source_url: 'https://www.linear.app/?utm_source=x' }, { ...site, kind: 'repo', title: 'Servers', source_url: 'https://github.com/modelcontextprotocol/servers.git', meta: {} }] }))
  expect((await again.json()).results).toEqual([
    { status: 'exists', id: results[0].id, title: 'Linear' },
    { status: 'exists', id: results[1].id, title: 'Servers' },
  ])
  expect(await listItems({ world: 'saved' })).toHaveLength(2)
})

it('treats an item already in Mine as existing', async () => {
  const mine = await insertItem('mine', { kind: 'repo', title: 'servers', tagline: '', description: '', match_keys: ['github:modelcontextprotocol/servers'] })
  const res = await importItems(helper({ items: [{ ...site, kind: 'repo', source_url: 'https://github.com/modelcontextprotocol/servers' }] }))
  expect((await res.json()).results).toEqual([{ status: 'exists', id: mine.id, title: 'servers' }])
})

it('rejects a bad token and invalid items without writing', async () => {
  expect((await importItems(helper({ items: [site] }, 'wrong'.padEnd(32, '-')))).status).toBe(401)
  expect((await importItems(helper({ items: [{ ...site, kind: 'nonsense' }] }))).status).toBe(400)
  expect((await importItems(helper({ items: [] }))).status).toBe(400)
  expect((await importItems(helper({ items: [{ ...site, title: '' }] }))).status).toBe(400)
  expect(await listItems({ world: 'saved' })).toHaveLength(0)
})

const image = (n: number) => ({ kind: 'image' as const, title: `Image ${n}`, tagline: '', description: '', source_url: `https://img.example/${n}.jpg`, cover_url: `/api/files/${n}.jpg`, meta: { credit, width: 10, height: 10 } })
it('groups imported images of one set, joins the existing group on a re-run, and never groups the owner\'s own images', async () => {
  const own = await insertItem('saved', { kind: 'image', title: 'Mine', tagline: '', description: '', match_keys: ['url:own.example/a.jpg'] })
  const first = (await (await importItems(helper({ items: [image(1), image(2)] }))).json()).results.map((r: { id: string }) => r.id)
  const made = await (await importItems(helper({ groups: [{ title: 'Classics', item_ids: [...first, own.id] }] }))).json()
  expect(made.groups).toMatchObject([{ title: 'Classics', status: 'created', size: 2 }])
  const group = (await getItem(made.groups[0].id))!
  expect(group).toMatchObject({ kind: 'image', title: 'Classics', meta: { member_ids: first, credit } })
  expect((await getItem(own.id))!.meta.group_id).toBeUndefined()

  const again = (await (await importItems(helper({ items: [image(1), image(3)] }))).json()).results.map((r: { id: string }) => r.id)
  expect(again[0]).toBe(first[0])
  const joined = await (await importItems(helper({ groups: [{ title: 'Classics', item_ids: again }] }))).json()
  expect(joined.groups).toMatchObject([{ status: 'extended', id: group.id, size: 3 }])
  const unchanged = await (await importItems(helper({ groups: [{ title: 'Classics', item_ids: again }] }))).json()
  expect(unchanged.groups).toMatchObject([{ status: 'unchanged', id: group.id }])
  // A lone image does not make a group.
  const lone = (await (await importItems(helper({ items: [image(9)] }))).json()).results[0].id
  expect((await (await importItems(helper({ groups: [{ title: 'Solo', item_ids: [lone] }] }))).json()).groups).toMatchObject([{ status: 'unchanged', id: null }])
})
