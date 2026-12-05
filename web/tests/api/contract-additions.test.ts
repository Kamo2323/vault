// Task 0 (shared contract) for the 2026-11-13 additions: labels, group-member hiding, counts,
// new kinds, X/YouTube identity keys.
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { resetTestDb, useTestDb } from '@/lib/server/db'
import { getCounts, getItem, insertItem, listItems, listLabels, updateItem } from '@/lib/server/items'
import { normalizeLabels } from '@/lib/shared/labels'
import { matchKeysFor, xStatusId, youtubeId, detectPlatform } from '@/lib/shared/match-keys'

beforeEach(async () => { await useTestDb() })
afterEach(() => { resetTestDb() })

describe('normalizeLabels', () => {
  it('trims, collapses, dedupes case-insensitively keeping the first spelling, drops over-long', () => {
    expect(normalizeLabels([' Web  Design ', 'web design', 'UI', 'x'.repeat(41), '', 7])).toEqual(['Web Design', 'UI'])
  })
  it('keeps at most 12', () => {
    expect(normalizeLabels(Array.from({ length: 13 }, (_, i) => `L${i}`))).toHaveLength(12)
  })
})

describe('labels on items', () => {
  it('are stored normalized and filter lists case-insensitively', async () => {
    const design = await insertItem('saved', { kind: 'website', title: 'Rauno', tagline: '', description: '', labels: ['Web design', 'web design '] })
    await insertItem('saved', { kind: 'website', title: 'Retail AI', tagline: '', description: '' })
    expect(design.labels).toEqual(['Web design'])
    const hits = await listItems({ world: 'saved', kind: 'website', label: 'WEB DESIGN' })
    expect(hits.map((i) => i.title)).toEqual(['Rauno'])
    expect((await listItems({ world: 'saved', kind: 'website', q: 'web design' })).map((i) => i.title)).toEqual(['Rauno'])
    const patched = await updateItem(design.id, { labels: ['UI', ' ui', 'Web design'] })
    expect(patched?.labels).toEqual(['UI', 'Web design'])
  })
  it('listLabels counts per page, most used first, merging spellings', async () => {
    await insertItem('saved', { kind: 'image', title: 'a', tagline: '', description: '', labels: ['UI'] })
    await insertItem('saved', { kind: 'image', title: 'b', tagline: '', description: '', labels: ['ui', 'Websites'] })
    await insertItem('saved', { kind: 'website', title: 'c', tagline: '', description: '', labels: ['Web design'] })
    expect(await listLabels('saved', 'image')).toEqual([{ label: 'UI', count: 2 }, { label: 'Websites', count: 1 }])
  })
})

describe('image groups and counts', () => {
  it('hides grouped images from lists unless include_members, counts images not group cards', async () => {
    const a = await insertItem('saved', { kind: 'image', title: 'a', tagline: '', description: '' })
    const b = await insertItem('saved', { kind: 'image', title: 'b', tagline: '', description: '' })
    const lone = await insertItem('saved', { kind: 'image', title: 'lone', tagline: '', description: '' })
    const group = await insertItem('saved', { kind: 'image', title: 'Set', tagline: '', description: '', meta: { member_ids: [a.id, b.id] } })
    await updateItem(a.id, { meta: { group_id: group.id } })
    await updateItem(b.id, { meta: { group_id: group.id } })
    const shown = (await listItems({ world: 'saved', kind: 'image' })).map((i) => i.title).sort()
    expect(shown).toEqual(['Set', 'lone'])
    expect((await listItems({ world: 'saved', kind: 'image', include_members: true })).length).toBe(4)
    expect((await getCounts()).saved.image).toBe(3)
    expect((await getItem(lone.id))?.meta.group_id).toBeUndefined()
  })
})

describe('new kinds', () => {
  it('stores posts and videos and counts them', async () => {
    await insertItem('saved', { kind: 'post', title: 'A post', tagline: '', description: '', meta: { x: { id: '20', author_name: 'jack', handle: 'jack', avatar_url: null, posted_at: null, text: 'just setting up my twttr' } } })
    await insertItem('saved', { kind: 'video', title: 'Launch', tagline: '', description: '', meta: { video: { src: 'https://video.twimg.com/a.mp4', embed: null, page_url: null, site: 'x.com' } } })
    const counts = await getCounts()
    expect([counts.saved.post, counts.saved.video]).toEqual([1, 1])
    expect((await listItems({ world: 'saved', q: 'twttr' })).map((i) => i.kind)).toEqual(['post'])
  })
})

describe('identity keys', () => {
  it('reads X status ids from every X host form', () => {
    expect(xStatusId('https://twitter.com/a/status/123?s=20')).toBe('123')
    expect(xStatusId('x.com/i/web/status/456')).toBe('456')
    expect(xStatusId('https://mobile.twitter.com/someone/status/789/photo/1')).toBe('789')
    expect(xStatusId('https://fxtwitter.com/a/status/1')).toBe('1')
    expect(xStatusId('https://x.com/a')).toBeNull()
    expect(xStatusId('https://notx.com/a/status/1')).toBeNull()
    expect(detectPlatform('https://mobile.twitter.com/a/status/1')).toBe('x')
  })
  it('makes x.com and twitter.com links of one post the same thing', () => {
    const a = matchKeysFor({ source_url: 'https://x.com/a/status/99' })
    const b = matchKeysFor({ source_url: 'https://twitter.com/A/status/99?s=46' })
    expect(a).toContain('x:99')
    expect(b).toContain('x:99')
  })
  it('reads YouTube ids', () => {
    expect(youtubeId('https://youtu.be/dQw4w9WgXcQ?t=3')).toBe('dQw4w9WgXcQ')
    expect(youtubeId('https://www.youtube.com/watch?v=dQw4w9WgXcQ&list=x')).toBe('dQw4w9WgXcQ')
    expect(youtubeId('https://youtube.com/shorts/7OVSLI-145s')).toBe('7OVSLI-145s')
    expect(youtubeId('https://example.com/watch?v=dQw4w9WgXcQ')).toBeNull()
  })
})
