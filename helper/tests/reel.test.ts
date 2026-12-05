import { afterEach, expect, test, vi } from 'vitest'
import { rm } from 'node:fs/promises'
import path from 'node:path'
import { creatorFromUrl, pageMeta, reelInfo } from '../src/jobs/reel'

const root = path.resolve('tests/.tmp/reel')
afterEach(async () => { await rm(root, { recursive: true, force: true }) })
const guard = async (raw: string) => new URL(raw)

test('page metadata comes from og tags, falling back to twitter tags and the title', () => {
  expect(pageMeta(`<title>Fallback</title><meta property="og:title" content="Ana &amp; friends"><meta content='Line one' name='description'><meta property="og:image" content="/thumb.jpg">`))
    .toEqual({ 'og:title': 'Ana & friends', description: 'Line one', 'og:image': '/thumb.jpg', title: 'Fallback' })
  expect(creatorFromUrl('https://www.tiktok.com/@maker/video/1')).toBe('maker')
  expect(creatorFromUrl('https://www.instagram.com/reel/abc/')).toBeUndefined()
})
test('reel info reads the page and its thumbnail without downloading the video', async () => {
  const fetcher = vi.fn(async () => new Response('<meta property="og:title" content="Reel title"><meta property="og:description" content="Caption"><meta property="og:image" content="https://cdn.example/t.jpg">', { headers: { 'content-type': 'text/html; charset=utf-8' } }))
  const image = vi.fn(async () => ({ file: path.join(root, 'reel-poster', 'image.jpg'), bytes: Buffer.from(''), width: 1, height: 1, contentType: 'image/jpeg' }))
  const info = await reelInfo('https://www.tiktok.com/@maker/video/1', root, { fetcher, guard, image })
  expect(info).toEqual({ title: 'Reel title', description: 'Caption', creator: 'maker', poster: path.join(root, 'reel-poster', 'image.jpg') })
  expect(fetcher).toHaveBeenCalledTimes(1); expect((image.mock.calls[0] as any[])[0]).toBe('https://cdn.example/t.jpg')
})
test('a page that blocks the helper still gives a link-only reel', async () => {
  const info = await reelInfo('https://www.instagram.com/reel/abc/', root, { fetcher: async () => { throw new Error('blocked') }, guard })
  expect(info).toEqual({ title: '', description: '', creator: undefined, poster: undefined })
})
