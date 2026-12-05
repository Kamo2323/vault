import { afterEach, expect, test, vi } from 'vitest'
import { mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { inspectVideo, videoMetadata, UnsafeVideoUrl, NoPlayableVideo } from '../src/jobs/video'
import type { fetchPublic } from '../src/network'
import { settings } from '../src/config'
import { resetToolCache, ytDlpState } from '../src/tools'

// These tests run the real yt-dlp bridge; they skip on machines without python + yt-dlp.
const ytDlp = await ytDlpState(settings.python)
const withYtDlp = test.skipIf(!ytDlp.ok)

const root = path.resolve('tests/.tmp/video')
const guard = vi.fn(async (raw: string) => { const url = new URL(raw); if (url.hostname === '192.168.1.5') throw new Error('private network'); return url })
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/h9sAAAAASUVORK5CYII=', 'base64')
const fetcher = vi.fn<typeof fetchPublic>(async () => new Response(png, { headers: { 'content-type': 'image/png' } }))
afterEach(async () => { await rm(root, { recursive: true, force: true }); vi.clearAllMocks() })

test('treats URL-looking video text as text, not network addresses', async () => {
  const description = 'https://example.com\n\nWatch our launch...'
  const result = await inspectVideo('https://youtu.be/jNQXAC9IVRw', root, { guard, fetcher, runPython: async () => ({
    description, title: 'https://example.com Our launch', uploader: 'https://example.com Maker', channel: 'https://example.com Channel',
  }) })
  expect(result.description).toBe(description)
  expect(guard.mock.calls.some(([url]) => url === description)).toBe(false)
})

test('drops non-HTTP formats while still accepting a progressive format', async () => {
  const result = await inspectVideo('https://example.com/video', root, { guard, fetcher, runPython: async () => ({ formats: [
    { url: 'rtmp://stream.example/live', manifest_url: 'rtmp://stream.example/manifest', ext: 'mp4', height: 2160 },
    { url: 'https://cdn.example/video.mp4', ext: 'mp4', vcodec: 'avc1', acodec: 'aac', height: 720 },
  ] }) })
  expect(result.meta.src).toBe('https://cdn.example/video.mp4')
  expect(guard.mock.calls.some(([url]) => url.startsWith('rtmp:'))).toBe(false)
})

test.each([
  ['https://vimeo.com/channels/staffpicks/76979871', '76979871', undefined],
  ['https://vimeo.com/groups/shortfilms/videos/76979871', '76979871', undefined],
  ['https://vimeo.com/showcase/123456/video/76979871', '76979871', undefined],
  ['https://vimeo.com/album/123456/video/76979871', '76979871', undefined],
  ['https://vimeo.com/76979871', '76979871', undefined],
  ['https://vimeo.com/76979871/ab12cd34ef', '76979871', 'ab12cd34ef'],
  ['https://player.vimeo.com/video/76979871?h=ab12cd34ef', '76979871', 'ab12cd34ef'],
])('extracts the actual Vimeo video and optional hash from %s', async (url, id, hash) => {
  const runPython = vi.fn(async () => ({ title: 'Vimeo video' }))
  const result = await inspectVideo(url, root, { guard, fetcher, runPython })
  expect(result.meta.embed).toEqual({ provider: 'vimeo', id, ...(hash ? { hash } : {}) })
  expect(result.meta.page_url).toBe(url)
  expect(runPython.mock.calls[0]).toEqual([`https://player.vimeo.com/video/${id}${hash ? `?h=${hash}` : ''}`, expect.anything()])
})

test.each([
  ['https://youtu.be/jNQXAC9IVRw', 'youtube', 'jNQXAC9IVRw'],
  ['https://vimeo.com/76979871', 'vimeo', '76979871'],
])('preserves a URL-derived embed when extraction fails for %s', async (url, provider, id) => {
  const result = await inspectVideo(url, root, { guard, fetcher, runPython: async () => { throw new Error('Could not start Python for video metadata. Check PYTHON_BIN.') } })
  expect(result.meta).toMatchObject({ src: null, embed: { provider, id }, page_url: url })
  expect(result.warning).toContain('Could not start Python')
  if (provider === 'youtube') {
    expect(fetcher.mock.calls[0][0]).toBe(`https://i.ytimg.com/vi/${id}/hqdefault.jpg`)
    expect(await readFile(result.poster!)).toEqual(png)
    expect(guard).toHaveBeenCalledWith(`https://i.ytimg.com/vi/${id}/hqdefault.jpg`)
  } else { expect(result.poster).toBeNull(); expect(fetcher).not.toHaveBeenCalled() }
})

test.each(['https://www.tiktok.com/@maker/video/123456', 'https://www.instagram.com/reel/abc/'])('keeps expiring social media source link-only for %s', async url => {
  const result = await inspectVideo(url, root, { guard, fetcher, runPython: async () => ({
    title: 'Launch', thumbnail: 'https://images.example/poster.png',
    formats: [{ url: 'https://cdn.example/signed.mp4?expires=1', ext: 'mp4', vcodec: 'avc1', acodec: 'aac' }],
  }) })
  expect(result.meta).toMatchObject({ src: null, page_url: url, embed: null })
  expect(result.poster).toBeTruthy()
})

test('preserves infrastructure errors on non-embed pages', async () => {
  await expect(inspectVideo('https://example.com/launch', root, { guard, fetcher, runPython: async () => { throw new Error('Video metadata response is too large.') } })).rejects.toThrow('Video metadata response is too large.')
})

withYtDlp('reports the extractor HTTP error instead of calling it missing media', async () => {
  const unavailable: typeof fetchPublic = async () => new Response('Service unavailable', { status: 503 })
  await expect(videoMetadata('https://example.com/launch', { guard, fetcher: unavailable })).rejects.toThrow('503')
}, 20_000)

withYtDlp('marks an unsupported page as no playable media', async () => {
  const html: typeof fetchPublic = async () => new Response('<html><title>Article</title>No video</html>', { headers: { 'content-type': 'text/html' } })
  await expect(videoMetadata('https://example.com/article', { guard, fetcher: html })).rejects.toBeInstanceOf(NoPlayableVideo)
}, 20_000)

test.each([
  ['https://www.youtube.com/watch?v=jNQXAC9IVRw', 'youtube', 'jNQXAC9IVRw'],
  ['https://youtu.be/jNQXAC9IVRw', 'youtube', 'jNQXAC9IVRw'],
  ['https://vimeo.com/76979871', 'vimeo', '76979871'],
])('inspects %s as an embed with a copied poster', async (url, provider, id) => {
  const runPython = vi.fn(async (_url: string) => ({ id, title: 'Original title', description: 'Original description', uploader: 'Maker', thumbnail: 'https://images.example/poster.png', duration: 14, width: 1920, height: 1080 }))
  const result = await inspectVideo(url, root, { runPython, guard, fetcher })
  if (provider === 'vimeo') expect(runPython.mock.calls[0]?.[0]).toBe(`https://player.vimeo.com/video/${id}`)
  expect(result).toMatchObject({ meta: { src: null, embed: { provider, id }, duration_s: 14 }, title: 'Original title', description: 'Original description', uploader: 'Maker', width: 1920 })
  expect(await readFile(result.poster!)).toEqual(png)
})
test('direct mp4 downloads guarded bytes, extracts a local poster and deletes the temporary video', async () => {
  fetcher.mockResolvedValueOnce(new Response('local movie', { headers: { 'content-type': 'video/mp4' } }))
  const ffmpeg = vi.fn(async (input: string, output: string) => {
    expect(await readFile(input, 'utf8')).toBe('local movie'); expect(input.startsWith(root)).toBe(true)
    await writeFile(output, png)
  })
  const result = await inspectVideo('https://media.example/launch.mp4', root, { guard, fetcher, ffmpeg })
  expect(result.meta).toMatchObject({ src: 'https://media.example/launch.mp4', embed: null })
  expect(result.poster).toBeTruthy(); expect(ffmpeg).toHaveBeenCalledTimes(1)
  expect(fetcher.mock.calls[0][1]?.headers).toMatchObject({ Range: 'bytes=0-26214399' })
  expect((await readdir(root)).some(x => x.endsWith('.mp4'))).toBe(false)
})
test('caps a streaming download at 25 MB even if the server ignores Range', async () => {
  const cancel = vi.fn(); let chunks = 0
  fetcher.mockResolvedValueOnce(new Response(new ReadableStream({ pull(c) { chunks++; c.enqueue(new Uint8Array(1024 * 1024)) }, cancel })))
  const ffmpeg = vi.fn(async (input: string) => { expect((await readFile(input)).length).toBe(25 * 1024 * 1024); throw new Error('no frame') })
  expect((await inspectVideo('https://media.example/launch.mp4', root, { guard, fetcher, ffmpeg })).poster).toBeNull()
  expect(cancel).toHaveBeenCalled(); expect(chunks).toBeLessThanOrEqual(27)
  expect((await readdir(root)).some(x => x.endsWith('.mp4'))).toBe(false)
})
test('selects progressive HTTPS mp4 over audio-only and adaptive streams', async () => {
  const result = await inspectVideo('https://example.com/video', root, { guard, fetcher, runPython: async () => ({ formats: [
    { url: 'https://cdn.example/audio.mp4', ext: 'mp4', vcodec: 'none', acodec: 'aac', height: 2000 },
    { url: 'https://cdn.example/adaptive.mp4', ext: 'mp4', vcodec: 'avc1', acodec: 'none', height: 2000 },
    { url: 'https://cdn.example/small.mp4', ext: 'mp4', vcodec: 'avc1', acodec: 'aac', height: 720 },
    { url: 'https://cdn.example/big.mp4', ext: 'mp4', vcodec: 'avc1', acodec: 'aac', height: 1080 },
  ] }) })
  expect(result.meta.src).toBe('https://cdn.example/big.mp4')
})
test.each(['url', 'thumbnail', 'manifest_url'])('refuses a private metadata %s without fetching it', async field => {
  await expect(inspectVideo('https://example.com/video', root, { guard, fetcher, runPython: async () => ({ [field]: 'http://192.168.1.5/admin', ext: 'mp4' }) })).rejects.toBeInstanceOf(UnsafeVideoUrl)
  expect(fetcher.mock.calls.every(([url]) => !url.includes('192.168.1.5'))).toBe(true)
})
test('refuses browser URLs and private input before starting yt-dlp', async () => {
  const runPython = vi.fn()
  await expect(inspectVideo('blob:https://example.com/id', root, { runPython, guard })).rejects.toThrow('browser-only')
  await expect(inspectVideo('http://192.168.1.5/a.mp4', root, { runPython, guard })).rejects.toBeInstanceOf(UnsafeVideoUrl)
  expect(runPython).not.toHaveBeenCalled()
})
test('no playable media explains the website fallback', async () => {
  await expect(inspectVideo('https://example.com/page', root, { guard, runPython: async () => ({ title: 'An article', formats: [] }) })).rejects.toThrow('No playable video found')
})
withYtDlp('real isolated yt-dlp extracts through the guarded IPC fetcher only', async () => {
  const seen: string[] = []
  const fetcher: typeof fetchPublic = async (url, init, guard) => {
    await guard!(url); seen.push(url)
    if (url === 'https://example.com/launch') return new Response('<html><head><title>Launch</title></head><body><video src="https://cdn.example/launch.mp4" controls></video></body></html>', { headers: { 'content-type': 'text/html' } })
    if (url === 'https://cdn.example/launch.mp4') return new Response(null, { headers: { 'content-type': 'video/mp4' } })
    throw new Error(`Unexpected network request: ${url}`)
  }
  const result = await videoMetadata('https://example.com/launch', { guard, fetcher })
  expect(result.url ?? result.formats?.[0]?.url).toBe('https://cdn.example/launch.mp4')
  expect(seen).toContain('https://example.com/launch')
}, 20_000)
withYtDlp('yt-dlp extractor requests to private targets are refused by the bridge', async () => {
  const fetcher: typeof fetchPublic = async (_url, _init, guard) => {
    await guard!('http://192.168.1.5/redirect')
    throw new Error('must not reach this')
  }
  await expect(videoMetadata('https://example.com/launch', { guard, fetcher })).rejects.toBeInstanceOf(UnsafeVideoUrl)
}, 20_000)

test('without python or yt-dlp a page video is filed as a plain link without a poster', async () => {
  const python = settings.python
  settings.python = 'vault-test-missing-python'; resetToolCache()
  try {
    const result = await inspectVideo('https://example.com/launch', root, { guard, fetcher: async () => new Response(null, { headers: { 'content-type': 'text/html' } }) })
    expect(result).toMatchObject({ poster: null, meta: { src: null, embed: null, page_url: 'https://example.com/launch' } })
    expect(result.warning).toMatch(/vault-test-missing-python is not installed/)
  } finally { settings.python = python; resetToolCache() }
})
