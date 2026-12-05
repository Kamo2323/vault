import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { resetTestDb, useTestDb } from '@/lib/server/db'
import { listItems, getItem, getCounts } from '@/lib/server/items'
import { createChatTurn, chatSnapshot } from '@/lib/server/chat'
import { completeJob } from '@/lib/server/jobs'
import type { NewItem } from '@/lib/types'

beforeEach(async () => { await useTestDb(); vi.stubEnv('VAULT_HELPER_TOKEN', 'test-helper-secret'.padEnd(32, '-')) })
afterEach(() => { resetTestDb(); vi.unstubAllEnvs() })

const STATUS = '1846987139428634858'
const postUrl = `https://x.com/rauno/status/${STATUS}`
function payload(opts: { photos?: number; video?: boolean } = {}): NewItem[] {
  const { photos = 3, video = true } = opts
  const items: NewItem[] = [{
    kind: 'post', title: 'Rauno on tiny interactions', tagline: 'A thread about motion', description: 'Three screens and a clip', body_md: 'Full text',
    source_url: postUrl, source_platform: 'x', cover_url: '/api/files/p0.jpg', labels: ['UI'],
    meta: { x: { id: STATUS, author_name: 'Rauno', handle: 'rauno', avatar_url: null, posted_at: null, text: 'Full text' } },
  }]
  for (let i = 0; i < photos; i++) items.push({ kind: 'image', title: `Screen ${i + 1}`, tagline: '', description: '', source_url: `https://pbs.twimg.com/media/img${i}.jpg`, source_platform: 'x', cover_url: `/api/files/i${i}.jpg`, meta: { width: 800, height: 600, palette: [`#00000${i}`, '#ffffff'] } })
  if (video) items.push({ kind: 'video', title: 'Demo clip', tagline: '', description: '', source_url: 'https://video.twimg.com/ext/clip.mp4', source_platform: 'x', cover_url: '/api/files/v.jpg', meta: { video: { src: 'https://video.twimg.com/ext/clip.mp4', embed: null, page_url: postUrl, site: 'x.com' } } })
  return items
}
async function send(items: NewItem[]) {
  const turn = await createChatTurn(postUrl, 'web')
  return { turn, done: await completeJob(turn.job.id, { status: 'done', items }) }
}

it('post + 3 images + video: 1 post, 3 grouped images, 1 group, 1 video, all linked back', async () => {
  const { done } = await send(payload())
  const all = await listItems({ world: 'saved', include_members: true })
  const post = all.find(i => i.kind === 'post')!
  const images = all.filter(i => i.kind === 'image' && !i.meta.member_ids)
  const group = all.find(i => i.meta.member_ids)!
  const video = all.find(i => i.kind === 'video')!
  expect(all).toHaveLength(6)
  expect(post.labels).toEqual(['UI'])
  expect(images).toHaveLength(3)
  expect(images.every(i => i.meta.group_id === group.id && i.meta.from_post_id === post.id)).toBe(true)
  expect(group).toMatchObject({ kind: 'image', title: 'Rauno on tiny interactions', tagline: '3 images from @rauno', description: 'A thread about motion', cover_url: '/api/files/i0.jpg', match_keys: [`group:x:${STATUS}`] })
  expect(group.meta).toMatchObject({ from_post_id: post.id, palette: ['#000000', '#ffffff', '#000001', '#000002'] })
  expect([...group.meta.member_ids!].sort()).toEqual(images.map(i => i.id).sort())
  expect(video.meta.from_post_id).toBe(post.id)
  expect(post.meta.found_item_ids).toEqual(expect.arrayContaining([group.id, video.id, ...images.map(i => i.id)]))
  // the grid hides the members; the grid shows the group only
  expect((await listItems({ world: 'saved', kind: 'image' })).map(i => i.id)).toEqual([group.id])
  expect(done.map(i => i.kind)).toEqual(['post', 'image', 'video'])
  expect((await getCounts()).saved).toMatchObject({ post: 1, image: 3, video: 1 })
  const snap = await chatSnapshot()
  expect(snap.messages.find(m => m.role === 'agent')?.body).toBe('Filed **Rauno on tiny interactions** in Saved › X posts (+3 images as a group, +1 video).')
})

it('post completion is idempotent: the same payload twice files nothing twice and says already saved', async () => {
  await send(payload())
  const before = await listItems({ world: 'saved', include_members: true })
  const { turn, done } = await send(payload())
  const after = await listItems({ world: 'saved', include_members: true })
  expect(after.map(i => i.id).sort()).toEqual(before.map(i => i.id).sort())
  expect(after.filter(i => i.meta.member_ids)).toHaveLength(1)
  expect(done.map(i => i.kind)).toEqual(['post', 'image', 'video'])
  const reply = (await chatSnapshot()).messages.find(m => m.job_id === turn.job.id && m.role === 'agent')
  expect(reply?.body).toBe('You already saved **Rauno on tiny interactions** in Saved › X posts.')
  const group = after.find(i => i.meta.member_ids)!
  expect(group.meta.member_ids).toHaveLength(3)
  expect(after.filter(i => i.meta.group_id === group.id)).toHaveLength(3)
})

it('one photo is not a group; the lone photo links back to the post', async () => {
  await send(payload({ photos: 1, video: false }))
  const all = await listItems({ world: 'saved', include_members: true })
  expect(all.map(i => i.kind).sort()).toEqual(['image', 'post'])
  const post = all.find(i => i.kind === 'post')!
  expect(all.find(i => i.kind === 'image')!.meta.group_id).toBeUndefined()
  expect(all.find(i => i.kind === 'image')!.meta.from_post_id).toBe(post.id)
  expect((await getItem(post.id))!.meta.found_item_ids).toHaveLength(1)
})

it('a text-only post files one item; reels keep their found-items behaviour', async () => {
  await send(payload({ photos: 0, video: false }))
  expect(await listItems({ world: 'saved' })).toHaveLength(1)
  const turn = await createChatTurn('https://instagram.com/reel/abc', 'web')
  const items = await completeJob(turn.job.id, { status: 'done', items: [
    { kind: 'reel', title: 'Reel', tagline: '', description: '', source_url: 'https://instagram.com/reel/abc' },
    { kind: 'repo', title: 'Found repo', tagline: '', description: '', source_url: 'https://github.com/a/b' },
  ] })
  expect(items[0].meta.found_item_ids).toEqual([items[1].id])
  expect(items[1].meta.from_reel_id).toBe(items[0].id)
})
