import { afterEach, beforeEach, expect, it } from 'vitest'
import { resetTestDb, useTestDb } from '@/lib/server/db'
import { getItem, insertItem, listItems } from '@/lib/server/items'
import { createGroup } from '@/lib/server/groups'
import { POST as create } from '@/app/api/groups/route'
import { PATCH, DELETE as undo } from '@/app/api/groups/[id]/route'
import { DELETE as removeItem } from '@/app/api/items/[id]/route'
import { request, session } from './fixtures'

beforeEach(async () => { await useTestDb() })
afterEach(() => { resetTestDb() })
const params = (id: string) => ({ params: Promise.resolve({ id }) })
const img = (title: string, palette: string[] = []) => insertItem('saved', { kind: 'image', title, tagline: '', description: '', cover_url: `/api/files/${title}.jpg`, meta: { palette, width: 400, height: 300 } })
const grid = async () => (await listItems({ world: 'saved', kind: 'image' })).map(i => i.title)

it('creates a group: members hidden, group on the grid with cover, count and merged palette', async () => {
  const cookie = await session()
  const [a, b, c] = [await img('a', ['#111111']), await img('b', ['#111111', '#222222']), await img('c')]
  const res = await create(request('/api/groups', { title: 'Calm dashboards', item_ids: [a.id, b.id, c.id] }, cookie))
  expect(res.status).toBe(200)
  const { item: group } = await res.json()
  expect(group).toMatchObject({ kind: 'image', title: 'Calm dashboards', tagline: '3 images', cover_url: '/api/files/a.jpg' })
  expect(group.meta).toMatchObject({ member_ids: [a.id, b.id, c.id], palette: ['#111111', '#222222'] })
  expect((await getItem(b.id))!.meta.group_id).toBe(group.id)
  expect(await grid()).toEqual(['Calm dashboards'])
})

it('refuses fewer than 2, a group inside a group, an already grouped image, a non-image and no session', async () => {
  const cookie = await session()
  const [a, b, c] = [await img('a'), await img('b'), await img('c')]
  const site = await insertItem('saved', { kind: 'website', title: 'site', tagline: '', description: '' })
  expect((await create(request('/api/groups', { title: 'x', item_ids: [a.id] }, cookie))).status).toBe(400)
  expect((await create(request('/api/groups', { title: 'x', item_ids: [a.id, site.id] }, cookie))).status).toBe(400)
  expect((await create(request('/api/groups', { title: 'x', item_ids: [a.id, b.id] }, ''))).status).toBe(401)
  const group = await createGroup({ title: 'g', item_ids: [a.id, b.id] })
  expect((await create(request('/api/groups', { title: 'x', item_ids: [group.id, c.id] }, cookie))).status).toBe(400)
  expect((await create(request('/api/groups', { title: 'x', item_ids: [a.id, c.id] }, cookie))).status).toBe(409)
  expect((await create(request('/api/groups', { title: 'x', item_ids: [a.id, 'nope'] }, cookie))).status).toBe(404)
})

it('removing an image keeps the group; the cover follows; adding works', async () => {
  const cookie = await session()
  const [a, b, c, d] = [await img('a'), await img('b'), await img('c'), await img('d')]
  const group = await createGroup({ title: 'g', item_ids: [a.id, b.id, c.id] })
  const res = await PATCH(request('/api/groups/x', { remove: [a.id], title: 'Renamed' }, cookie, 'PATCH'), params(group.id))
  const body = await res.json()
  expect(body.dissolved).toBe(false)
  expect(body.item).toMatchObject({ title: 'Renamed', tagline: '2 images', cover_url: '/api/files/b.jpg' })
  expect(body.item.meta.member_ids).toEqual([b.id, c.id])
  expect((await getItem(a.id))!.meta.group_id).toBeUndefined()
  const added = await (await PATCH(request('/api/groups/x', { add: [d.id] }, cookie, 'PATCH'), params(group.id))).json()
  expect(added.item.meta.member_ids).toEqual([b.id, c.id, d.id])
  expect((await grid()).sort()).toEqual(['Renamed', 'a'])
})

it('removing until one is left dissolves the group; images stay on the grid', async () => {
  const cookie = await session()
  const [a, b] = [await img('a'), await img('b')]
  const group = await createGroup({ title: 'g', item_ids: [a.id, b.id] })
  const res = await PATCH(request('/api/groups/x', { remove: [a.id] }, cookie, 'PATCH'), params(group.id))
  expect((await res.json()).dissolved).toBe(true)
  expect(await getItem(group.id)).toBeNull()
  expect((await getItem(b.id))!.meta.group_id).toBeUndefined()
  expect((await grid()).sort()).toEqual(['a', 'b'])
})

it('undo group (DELETE) frees every image and keeps them', async () => {
  const cookie = await session()
  const [a, b, c] = [await img('a'), await img('b'), await img('c')]
  const group = await createGroup({ title: 'g', item_ids: [a.id, b.id, c.id] })
  expect((await undo(request('/api/groups/x', undefined, cookie, 'DELETE'), params(group.id))).status).toBe(200)
  expect(await getItem(group.id)).toBeNull()
  expect((await grid()).sort()).toEqual(['a', 'b', 'c'])
  expect((await undo(request('/api/groups/x', undefined, cookie, 'DELETE'), params(group.id))).status).toBe(404)
})

it('deleting the group item keeps the images; deleting a member updates the group and dissolves it at one', async () => {
  const cookie = await session()
  const [a, b, c] = [await img('a'), await img('b'), await img('c')]
  const group = await createGroup({ title: 'g', item_ids: [a.id, b.id, c.id] })
  // delete a member: 2 left, group stays
  expect((await removeItem(request('/api/items/x', undefined, cookie, 'DELETE'), params(a.id))).status).toBe(200)
  expect((await getItem(group.id))!.meta.member_ids).toEqual([b.id, c.id])
  expect((await getItem(group.id))!.cover_url).toBe('/api/files/b.jpg')
  // delete another: 1 left, group dissolves and the last image returns
  expect((await removeItem(request('/api/items/x', undefined, cookie, 'DELETE'), params(b.id))).status).toBe(200)
  expect(await getItem(group.id)).toBeNull()
  expect(await grid()).toEqual(['c'])
  // a fresh group, then delete the group item itself
  const [d, e] = [await img('d'), await img('e')]
  const g2 = await createGroup({ title: 'g2', item_ids: [d.id, e.id] })
  expect((await removeItem(request('/api/items/x', undefined, cookie, 'DELETE'), params(g2.id))).status).toBe(200)
  expect((await grid()).sort()).toEqual(['c', 'd', 'e'])
  expect((await getItem(d.id))!.meta.group_id).toBeUndefined()
})
