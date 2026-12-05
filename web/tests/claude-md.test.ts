import { describe, expect, it } from 'vitest'
import { itemToClaudeMarkdown, itemsToClaudeMarkdown } from '@/lib/shared/claude-md'
import type { Item } from '@/lib/types'

const base: Item = {
  id: 'i1', world: 'saved', kind: 'website', title: 'T', tagline: 'tag', description: '', body_md: '', cover_url: null, cover_alt: '', source_url: null, source_platform: null,
  note: '', tags: [], labels: [], meta: {}, match_keys: [], local_key: null, graduated_to: null, created_at: '2026-11-13T00:00:00Z', updated_at: '2026-11-13T00:00:00Z',
}
const make = (over: Partial<Item>): Item => ({ ...base, ...over })

describe('Copy for Claude', () => {
  it('renders an X post with author, date and the full text', () => {
    const md = itemToClaudeMarkdown(make({
      kind: 'post', title: 'A thread', source_url: 'https://x.com/rauno/status/1', labels: ['UI'],
      meta: { x: { id: '1', author_name: 'Rauno', handle: 'rauno', avatar_url: null, posted_at: '2026-11-12T09:00:00Z', text: 'Line one\nLine two' } },
    }))
    expect(md).toContain('### A thread (x post, saved, not installed yet)')
    expect(md).toContain('- Author: Rauno (@rauno)')
    expect(md).toContain('- Posted: 2026-11-12T09:00:00Z')
    expect(md).toContain('> Line one\n> Line two')
    expect(md).toContain('- Labels: UI')
    expect(md).toContain('- Source: https://x.com/rauno/status/1')
  })
  it('uses the article text and says when only a preview exists', () => {
    const md = itemToClaudeMarkdown(make({
      kind: 'post', title: 'Article',
      meta: { x: { id: '2', author_name: 'A', handle: 'a', avatar_url: null, posted_at: null, text: 'short', article: { title: 'Big idea', text: 'The preview only', complete: false } } },
    }))
    expect(md).toContain('- Article: Big idea')
    expect(md).toContain('> The preview only')
    expect(md).toContain('only a preview')
  })
  it('renders videos with the playable address, embeds as watch links, and the poster', () => {
    const direct = itemToClaudeMarkdown(make({ kind: 'video', title: 'Clip', cover_url: '/api/files/p.jpg', meta: { video: { src: 'https://cdn.example/a.mp4', embed: null, page_url: 'https://x.com/a/status/1', site: 'x.com', duration_s: 75 } } }), 'https://vault.test')
    expect(direct).toContain('- Video: https://cdn.example/a.mp4')
    expect(direct).toContain('- Length: 1:15')
    expect(direct).toContain('- Poster: https://vault.test/api/files/p.jpg')
    const yt = itemToClaudeMarkdown(make({ kind: 'video', title: 'Launch', meta: { video: { src: null, embed: { provider: 'youtube', id: 'dQw4w9WgXcQ' }, page_url: null, site: 'YouTube' } } }))
    expect(yt).toContain('- Video: https://www.youtube.com/watch?v=dQw4w9WgXcQ')
    const vimeo = itemToClaudeMarkdown(make({ kind: 'video', title: 'V', meta: { video: { src: null, embed: { provider: 'vimeo', id: '123456' }, page_url: null, site: 'Vimeo' } } }))
    expect(vimeo).toContain('- Video: https://vimeo.com/123456')
  })
  it('renders an image group as one design reference with every member image', () => {
    const a = make({ id: 'a', kind: 'image', title: 'Screen 1', cover_url: '/api/files/a.jpg' })
    const b = make({ id: 'b', kind: 'image', title: 'Screen 2', cover_url: 'https://cdn.example/b.jpg' })
    const group = make({ id: 'g', kind: 'image', title: 'Calm dashboards', tagline: '2 images', labels: ['UI'], meta: { member_ids: ['a', 'b'], palette: ['#111111'] } })
    const md = itemToClaudeMarkdown(group, 'https://vault.test', [a, b])
    expect(md).toContain('(image group, saved, not installed yet)')
    expect(md).toContain('Images in this set (2)')
    expect(md).toContain('- https://vault.test/api/files/a.jpg (Screen 1)'.replace('- ', '  - '))
    expect(md).toContain('https://cdn.example/b.jpg (Screen 2)')
    expect(md).not.toContain('- Image:')
    const page = itemsToClaudeMarkdown('Saved images', [group], 'https://vault.test', new Map([[a.id, a], [b.id, b]]))
    expect(page).toContain('Screen 2')
  })
  it('leaves other kinds as they were', () => {
    const md = itemToClaudeMarkdown(make({ title: 'Site', cover_url: '/api/files/s.jpg', meta: { palette: ['#fff'] } }), 'https://v.test')
    expect(md).toBe('### Site (website, saved, not installed yet)\ntag\n\n- Palette: #fff\n- Image: https://v.test/api/files/s.jpg\n')
  })
})
