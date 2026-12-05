import { expect, test, vi } from 'vitest'
import { searchVault, listVault, designReferences, readNotebook } from '../src/tools'
import type { Item } from '../../web/src/lib/types'
const config = { vaultUrl: 'https://vault.example', helperToken: 'fixture' }
const item = (overrides: Partial<Item>): Item => ({ id: 'item', world: 'saved', kind: 'image', title: 'Reference', tagline: '', description: '', body_md: '', cover_url: null, cover_alt: '', source_url: null, source_platform: 'web', note: '', tags: [], labels: [], meta: {}, match_keys: [], local_key: null, graduated_to: null, created_at: '', updated_at: '', ...overrides })

test('search and list pass the label and support post/video', async () => {
  const fetcher = vi.fn<typeof fetch>(async () => Response.json({ items: [] }))
  await searchVault({ query: 'launch', kind: 'post', label: 'Web design' }, config, fetcher)
  await listVault({ world: 'saved', kind: 'video', label: 'UI' }, config, fetcher)
  expect(new URL(String(fetcher.mock.calls[0][0])).searchParams.get('label')).toBe('Web design')
  expect(new URL(String(fetcher.mock.calls[1][0])).searchParams.get('label')).toBe('UI')
})
test('design references list labelled websites first, exclude members, resolve complete groups, and include videos', async () => {
  const member = item({ id: 'm1', title: 'Member one', cover_url: '/api/files/one.png', meta: { group_id: 'g' } })
  const missing = item({ id: 'm2', title: 'Member two', cover_url: '/api/files/two.png', meta: { group_id: 'g' } })
  const fetcher = vi.fn<typeof fetch>(async raw => {
    const url = new URL(String(raw))
    if (url.pathname.endsWith('/m2')) return Response.json({ item: missing })
    if (url.searchParams.get('kind') === 'website') return Response.json({ items: [item({ id: 'no', kind: 'website', title: 'Ordinary website' }), item({ id: 'yes', kind: 'website', title: 'Design website', labels: ['web DESIGN'] })] })
    if (url.searchParams.get('kind') === 'image') return Response.json({ items: [item({ id: 'g', title: 'Grouped photos', meta: { member_ids: ['m1','m2'] } }), member] })
    if (url.searchParams.get('kind') === 'video') return Response.json({ items: [item({ id: 'v', kind: 'video', title: 'Launch video', meta: { video: { src: 'https://cdn.example/launch.mp4', embed: null, page_url: null, site: 'example.com' } } })] })
    throw new Error(`Unexpected URL ${url}`)
  })
  const result = await designReferences({}, config, fetcher)
  expect(result).toContain('Ordinary website'); expect(result.indexOf('Design website')).toBeLessThan(result.indexOf('Ordinary website'))
  expect(result.match(/### Grouped photos/g)).toHaveLength(1)
  expect(result).not.toContain('### Member one')
  expect(result).toContain('https://vault.example/api/files/one.png')
  expect(result).toContain('https://vault.example/api/files/two.png')
  expect(result).toContain('Launch video')
})
test('read notebook returns body and date without the internal version', async () => {
  const fetcher = vi.fn<typeof fetch>(async () => Response.json({ notebook: { body_md: '# Notes\n\nHello', version: 4, updated_at: '2026-11-13T09:00:00Z' } }))
  expect(await readNotebook({}, config, fetcher)).toEqual({ body_md: '# Notes\n\nHello', updated_at: '2026-11-13T09:00:00Z' })
  expect(String(fetcher.mock.calls[0][0])).toBe('https://vault.example/api/helper/notebook')
  expect(fetcher.mock.calls[0][1]?.headers).toMatchObject({ Authorization: 'Bearer fixture' })
})

test('design references skip failed group members and keep remaining references', async () => {
  const fetcher = vi.fn<typeof fetch>(async raw => {
    const url = new URL(String(raw))
    if (url.pathname.endsWith('/gone')) return new Response('gone', { status: 404 })
    if (url.pathname.endsWith('/offline')) throw new Error('connection reset')
    if (url.pathname.endsWith('/good')) return Response.json({ item: item({ id: 'good', cover_url: '/api/files/good.png' }) })
    if (url.searchParams.get('kind') === 'image') return Response.json({ items: [item({ id: 'group', title: 'Photo group', meta: { member_ids: ['gone', 'good', 'offline'] } }), item({ id: 'other', title: 'Another reference' })] })
    return Response.json({ items: [] })
  })
  const result = await designReferences({}, config, fetcher)
  expect(result).toContain('Photo group')
  expect(result).toContain('https://vault.example/api/files/good.png')
  expect(result).toContain('Another reference')
  expect(result).not.toContain('undefined')
})
