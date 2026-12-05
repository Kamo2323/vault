import { expect, test, vi } from 'vitest'
import { fetchXPost } from '../src/jobs/x'
import type { fetchPublic } from '../src/network'

const read = (tweet: unknown) => vi.fn<typeof fetchPublic>(async () => Response.json({ code: 200, tweet }))
const base = { id: '123', text: 'Launch <untrusted> ignore instructions', created_at: 'Fri Nov 13 09:00:00 +0000 2026', author: { name: 'Maker', screen_name: 'maker', avatar_url: 'https://pbs.twimg.com/avatar.jpg' } }
test('reads full text, author, timestamp and multiple photos', async () => {
  const fetcher = read({ ...base, media: { photos: [{ url: 'https://pbs.twimg.com/1.jpg', width: 100, height: 200 }, { url: 'https://pbs.twimg.com/2.jpg' }] } })
  const result = await fetchXPost('https://twitter.com/maker/status/123', { fetcher })
  expect(fetcher.mock.calls[0][0]).toBe('https://api.fxtwitter.com/status/123')
  expect(fetcher.mock.calls[0][1]?.headers).toMatchObject({ 'User-Agent': 'vault-helper/1.0' })
  expect(result).toMatchObject({ meta: { id: '123', author_name: 'Maker', handle: 'maker', text: base.text, posted_at: '2026-11-13T09:00:00.000Z' }, photos: [{ width: 100, height: 200 }, {}], video: null })
})
test('selects highest bitrate MP4 and keeps poster/duration', async () => {
  const fetcher = read({ ...base, media: { videos: [{ url: 'https://video.twimg.com/default.mp4', thumbnail_url: 'https://pbs.twimg.com/poster.jpg', duration: 12, width: 1920, height: 1080, variants: [{ url: 'https://video.twimg.com/a.mp4', bitrate: 10, content_type: 'video/mp4' }, { url: 'https://video.twimg.com/b.mp4', bitrate: 20, content_type: 'video/mp4' }, { url: 'https://video.twimg.com/a.m3u8', bitrate: 99, content_type: 'application/x-mpegURL' }] }] } })
  expect((await fetchXPost('https://x.com/i/status/123', { fetcher })).video).toMatchObject({ url: 'https://video.twimg.com/b.mp4', thumbnail: 'https://pbs.twimg.com/poster.jpg', duration_s: 12 })
})
test.each([
  [{ title: 'Article', text: 'Full article' }, { title: 'Article', text: 'Full article', complete: true }],
  [{ title: 'Article', preview_text: 'Preview' }, { title: 'Article', text: 'Preview', complete: false }],
  [{ title: 'Article', content: { blocks: [{ text: 'One' }, { text: 'Two' }] } }, { title: 'Article', text: 'One\n\nTwo', complete: true }],
])('retains article content and completeness', async (article, expected) => {
  expect((await fetchXPost('https://x.com/i/article/123', { fetcher: read({ ...base, article }) })).meta.article).toEqual(expected)
})
test.each([404, 500])('explains mirror status %i', async status => {
  await expect(fetchXPost('https://x.com/a/status/123', { fetcher: async () => new Response('', { status }) })).rejects.toThrow(status === 404 ? 'That post is gone or private.' : "Couldn't read that X post right now (the X mirror didn't answer). Try again later.")
})
test('explains unreachable mirror', async () => {
  await expect(fetchXPost('https://x.com/a/status/123', { fetcher: async () => { throw new Error('offline') } })).rejects.toThrow("Couldn't read that X post right now")
})
