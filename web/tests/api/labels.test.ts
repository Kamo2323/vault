import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { resetTestDb, useTestDb } from '@/lib/server/db'
import { insertItem } from '@/lib/server/items'
import { listQuery } from '@/lib/server/http'
import { GET as list } from '@/app/api/items/route'
import { PATCH } from '@/app/api/items/[id]/route'
import { GET as labels } from '@/app/api/labels/route'
import { GET as helperItems } from '@/app/api/helper/items/route'
import { request, session } from './fixtures'

beforeEach(async () => { await useTestDb(); vi.stubEnv('VAULT_HELPER_TOKEN', 'test-helper-secret'.padEnd(32, '-')) })
afterEach(() => { resetTestDb(); vi.unstubAllEnvs() })
const params = (id: string) => ({ params: Promise.resolve({ id }) })

it('PATCH labels normalizes them; unauthenticated is 401', async () => {
  const cookie = await session()
  const site = await insertItem('saved', { kind: 'website', title: 'Rauno', tagline: '', description: '' })
  const res = await PATCH(request('/api/items/x', { labels: [' Web  Design ', 'web design', 'UI', 'x'.repeat(41)] }, cookie, 'PATCH'), params(site.id))
  expect((await res.json()).item.labels).toEqual(['Web Design', 'UI'])
  expect((await PATCH(request('/api/items/x', { labels: ['UI'] }, '', 'PATCH'), params(site.id))).status).toBe(401)
})
it('GET /api/labels lists the labels used on a page with counts', async () => {
  const cookie = await session()
  await insertItem('saved', { kind: 'image', title: 'a', tagline: '', description: '', labels: ['UI'] })
  await insertItem('saved', { kind: 'image', title: 'b', tagline: '', description: '', labels: ['ui'] })
  const res = await labels(request('/api/labels?world=saved&kind=image', undefined, cookie, 'GET'))
  expect((await res.json()).labels).toEqual([{ label: 'UI', count: 2 }])
  expect((await labels(request('/api/labels?kind=image', undefined, '', 'GET'))).status).toBe(401)
  expect((await labels(request('/api/labels?kind=nonsense', undefined, cookie, 'GET'))).status).toBe(400)
})
it('GET /api/items filters by ?label and include_members', async () => {
  const cookie = await session()
  await insertItem('saved', { kind: 'website', title: 'Design one', tagline: '', description: '', labels: ['Web design'] })
  await insertItem('saved', { kind: 'website', title: 'Plain', tagline: '', description: '' })
  const member = await insertItem('saved', { kind: 'image', title: 'Member', tagline: '', description: '', meta: { group_id: 'g' } })
  const only = await (await list(request('/api/items?kind=website&label=web%20design', undefined, cookie, 'GET'))).json()
  expect(only.items.map((i: { title: string }) => i.title)).toEqual(['Design one'])
  const hidden = await (await list(request('/api/items?kind=image', undefined, cookie, 'GET'))).json()
  expect(hidden.items).toEqual([])
  const shown = await (await list(request('/api/items?kind=image&include_members=1', undefined, cookie, 'GET'))).json()
  expect(shown.items.map((i: { id: string }) => i.id)).toEqual([member.id])
  expect((await list(request('/api/items?kind=video', undefined, cookie, 'GET'))).status).toBe(200)
})
it('listQuery parses label and include_members for the helper route too', async () => {
  expect(listQuery(new Request('http://x/api?kind=post&label=UI&include_members=1'))).toMatchObject({ kind: 'post', label: 'UI', include_members: true })
  expect(listQuery(new Request('http://x/api?include_members=0')).include_members).toBe(false)
  expect(listQuery(new Request('http://x/api')).include_members).toBeUndefined()
  const req = request('/api/helper/items?label=UI', undefined, '', 'GET')
  req.headers.set('authorization', 'Bearer ' + 'test-helper-secret'.padEnd(32, '-'))
  await insertItem('saved', { kind: 'image', title: 'ui one', tagline: '', description: '', labels: ['UI'] })
  await insertItem('saved', { kind: 'image', title: 'other', tagline: '', description: '' })
  expect((await (await helperItems(req)).json()).items.map((i: { title: string }) => i.title)).toEqual(['ui one'])
})
