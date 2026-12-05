import { expect, test } from 'vitest'
import { sanitizeItem } from '../src/validate'

test.each(['javascript:alert(1)', 'data:text/html,hello', 'https://user:password@example.com/a', 'not a URL', 'https://example.com/' + 'x'.repeat(4000)])('sanitizes nested capture URLs: %s', value => {
  const result = sanitizeItem({ kind: 'video', title: 'Video', tagline: '', description: '', meta: {
    x: { id: '123', text: 'Post', author_name: 'Maker', handle: 'maker', posted_at: null, avatar_url: value },
    video: { src: value, embed: null, page_url: value, site: 'example.com' },
  } })
  expect(result.meta.x!.avatar_url).toBeNull()
  expect(result.meta.video!.src).toBeNull()
  expect(result.meta.video!.page_url).toBeNull()
})

test('requires HTTPS media while preserving sanitized HTTP pages and avatars', () => {
  const raw = { kind: 'video' as const, title: 'Video', tagline: '', description: '', meta: {
    x: { id: '123', text: 'Post', author_name: 'Maker', handle: 'maker', posted_at: null, avatar_url: 'http://EXAMPLE.com' },
    video: { src: 'http://example.com/video.mp4', embed: null, page_url: 'http://EXAMPLE.com', site: 'example.com' },
  } }
  const result = sanitizeItem(raw)
  expect(result.meta.x!.avatar_url).toBe('http://example.com/')
  expect(result.meta.video!.src).toBeNull()
  expect(result.meta.video!.page_url).toBe('http://example.com/')
  expect(raw.meta.video.src).toBe('http://example.com/video.mp4')
})

test('preserves HTTPS video media', () => {
  const result = sanitizeItem({ kind: 'video', title: 'Video', tagline: '', description: '', meta: {
    video: { src: 'https://CDN.example/video.mp4', embed: null, page_url: null, site: 'example.com' },
  } })
  expect(result.meta.video!.src).toBe('https://cdn.example/video.mp4')
})
