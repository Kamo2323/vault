import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { resetTestDb, useTestDb } from '@/lib/server/db'
import {
  deleteItem,
  findByMatchKeys,
  getCounts,
  getItem,
  insertItem,
  listGroups,
  listItems,
  relatedItems,
  updateItem,
} from '@/lib/server/items'
import { firstUrl, githubFullName, matchKeysFor, normalizeUrl } from '@/lib/shared/match-keys'
import { itemToClaudeMarkdown } from '@/lib/shared/claude-md'

beforeEach(async () => {
  await useTestDb()
})
afterEach(() => resetTestDb())

describe('items queries', () => {
  it('lists, counts, groups and searches', async () => {
    await insertItem('mine', { kind: 'skill', title: 'Reel', tagline: 'Watch a reel', description: '', meta: { group: 'Your skills' }, local_key: 'skill:own:reel' })
    await insertItem('mine', { kind: 'skill', title: 'Brainstorming', tagline: 'Find intent', description: '', meta: { group: 'superpowers' }, local_key: 'skill:plugin:superpowers:brainstorming' })
    await insertItem('saved', { kind: 'website', title: 'Linear', tagline: 'Dark UI', description: 'hairlines', tags: ['landing'] })
    const counts = await getCounts()
    expect(counts.mine.skill).toBe(2)
    expect(counts.saved.website).toBe(1)
    const groups = await listGroups('skill')
    expect(groups[0]).toEqual({ group: 'Your skills', count: 1 })
    expect((await listItems({ q: 'hairlines' })).map((i) => i.title)).toEqual(['Linear'])
    expect((await listItems({ world: 'mine', kind: 'skill' }))[0].title).toBe('Reel')
  })

  it('finds by match keys case-insensitively and hides graduated saved items', async () => {
    const saved = await insertItem('saved', { kind: 'skill', title: 'X', tagline: '', description: '', match_keys: ['skill:Excalidraw-Diagram'] })
    expect((await findByMatchKeys(['SKILL:excalidraw-diagram']))[0].id).toBe(saved.id)
    const mine = await insertItem('mine', { kind: 'skill', title: 'X', tagline: '', description: '', local_key: 'k' })
    const { getDb } = await import('@/lib/server/db')
    await (await getDb()).query('UPDATE items SET graduated_to = $1 WHERE id = $2', [mine.id, saved.id])
    expect((await listItems({ world: 'saved' })).length).toBe(0)
    expect((await getCounts()).saved.skill).toBe(0)
  })

  it('updates and deletes', async () => {
    const item = await insertItem('saved', { kind: 'image', title: 'A', tagline: '', description: '' })
    const updated = await updateItem(item.id, { note: 'love the glow', tags: ['glow'], meta: { palette: ['#000'] } })
    expect(updated?.note).toBe('love the glow')
    expect(updated?.meta.palette).toEqual(['#000'])
    expect(await deleteItem(item.id)).toBe(true)
    expect(await getItem(item.id)).toBeNull()
  })

  it('relates reel items to what they found', async () => {
    const found = await insertItem('saved', { kind: 'skill', title: 'Found', tagline: '', description: '' })
    const reel = await insertItem('saved', { kind: 'reel', title: 'Reel', tagline: '', description: '', meta: { found_item_ids: [found.id] } })
    expect((await relatedItems(reel)).map((i) => i.id)).toContain(found.id)
  })
})

describe('match keys', () => {
  it('normalizes urls', () => {
    expect(normalizeUrl('https://www.GitHub.com/Owner/Repo.git/')).toBe('github.com/owner/repo')
    expect(normalizeUrl('https://www.tiktok.com/@a/video/1?is_from_webapp=1&sender_device=pc')).toBe('tiktok.com/@a/video/1')
    expect(normalizeUrl('https://youtu.be/abc?si=x')).toBe('youtube.com/watch?v=abc')
  })
  it('extracts github full names and keys', () => {
    expect(githubFullName('https://github.com/obra/superpowers/tree/main/skills')).toBe('obra/superpowers')
    expect(githubFullName('https://github.com/topics/ai')).toBeNull()
    expect(matchKeysFor({ source_url: 'https://github.com/a/b', skill_name: 'My Skill' })).toEqual(['url:github.com/a/b', 'github:a/b', 'skill:my-skill'])
  })
  it('finds links in chat text but not file names in questions', () => {
    expect(firstUrl('check this https://linear.app/method out')).toBe('https://linear.app/method')
    expect(firstUrl('love the nav on stripe.com/payments')).toBe('stripe.com/payments')
    expect(firstUrl('which of my repos use node.js?')).toBeNull()
  })
})

describe('copy for claude', () => {
  it('writes a self-contained block', async () => {
    const item = await insertItem('saved', {
      kind: 'website', title: 'Linear', tagline: 'Dark UI', description: 'd', cover_url: '/seed/linear.jpg',
      source_url: 'https://linear.app', meta: { palette: ['#08090a'], layout_notes: 'hairlines' }, note: 'nav',
    })
    const md = itemToClaudeMarkdown(item, 'https://vault.example')
    expect(md).toContain('### Linear (website, saved, not installed yet)')
    expect(md).toContain('- Palette: #08090a')
    expect(md).toContain('- Image: https://vault.example/seed/linear.jpg')
    expect(md).toContain('- My note: nav')
  })
})
