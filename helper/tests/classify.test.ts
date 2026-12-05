import { afterEach, expect, test, vi } from 'vitest'
import { classify } from '../src/jobs/classify'

const guard = vi.fn(async (url: string) => new URL(url))
afterEach(() => { vi.unstubAllGlobals(); vi.clearAllMocks() })

test.each([
  ['https://github.com/a/b', '', 'github'],
  ['https://x.com/a/status/123', '', 'x'],
  ['https://twitter.com/i/status/123', '', 'x'],
  ['https://x.com/i/article/123', '', 'x'],
  ['https://youtube.com/shorts/abc', '', 'reel'],
  ['https://instagram.com/reel/abc', '', 'reel'],
  ['https://tiktok.com/@a/video/123', '', 'reel'],
  ['https://instagram.com/reel/abc', 'just save the video', 'video'],
  ['https://youtube.com/shorts/abc', 'video only', 'video'],
  ['https://youtube.com/watch?v=abc', '', 'video'],
  ['https://youtu.be/abc', '', 'video'],
  ['https://vimeo.com/123', '', 'video'],
  ['https://video.twimg.com/file.mp4', '', 'video'],
  ['https://example.com/file.MOV?x=1', '', 'video'],
  ['https://example.com/page', 'this video is useful', 'video'],
  ['https://example.com/page', '', 'website'],
])('routes %s (%s) to %s', async (url, note, kind) => {
  vi.stubGlobal('fetch', vi.fn(async () => new Response('', { headers: { 'content-type': 'text/html' } })))
  expect(await classify(url, guard, { note })).toBe(kind)
  expect(guard).toHaveBeenCalledWith(url)
})
test.each([['video/mp4', 'video'], ['image/png', 'image']])('routes MIME %s to %s', async (mime, kind) => {
  vi.stubGlobal('fetch', vi.fn(async () => new Response('', { headers: { 'content-type': mime } })))
  expect(await classify('https://example.com/file', guard)).toBe(kind)
})
test('rejects browser-only URLs with actionable copy', async () => {
  await expect(classify('blob:https://example.com/id', guard)).rejects.toThrow("That's a browser-only address. Send the post link instead.")
  expect(guard).not.toHaveBeenCalled()
})
