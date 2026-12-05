import { afterEach, expect, test, vi } from 'vitest'
import { mkdir, readdir, rm, utimes, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { processJob, type JobDeps } from '../src/jobs/add'
import type { Job } from '../src/contracts'
import type { VaultApi } from '../src/api'
import { UnsafeVideoUrl, NoPlayableVideo } from '../src/jobs/video'

vi.mock('node:dns/promises', () => ({ lookup: vi.fn(async () => [{ address: '93.184.216.34', family: 4 }]) }))
const root = path.resolve('tests/.tmp/additions')
afterEach(async () => { await rm(root, { recursive: true, force: true }) })
export const research = { kind: 'post', title: 'Launch', tagline: 'A launch', description: 'New launch.', body_md: 'A summary', source_url: null, install_prompt: '', tags: [], skill_name: '', mcp_name: '', npm_package: '', palette: [], fonts: [], layout_notes: '', transcript_summary: '' }
const job = (note = ''): Job => ({ id: 'h-test', kind: 'add', status: 'running', input_url: 'https://x.com/maker/status/123', input_text: '', note, steps: [], result_item_ids: [], answer_md: null, error: null, source: 'web', created_at: '', claimed_at: null, finished_at: null })
async function setup(json: unknown = { items: [research] }) {
  await mkdir(root, { recursive: true }); const file = path.join(root, 'image.png'); await writeFile(file, 'fixture')
  const post = vi.fn(async (_route: string, _body: any) => ({ items: [] }))
  const upload = vi.fn(async () => 'https://vault.example/photo.png')
  const run = vi.fn(async () => ({ json, text: '', usage: {}, costUsd: null }))
  const deps: JobDeps = { api: { post, upload } as unknown as VaultApi, run: run as any, workDir: root, classify: async () => 'x', x: async () => ({ meta: { id: '123', text: 'Full original text', author_name: 'Maker', handle: 'maker', avatar_url: null, posted_at: null }, photos: [{ url: 'https://pbs.twimg.com/a.jpg', width: 30, height: 40 }, { url: 'https://pbs.twimg.com/b.jpg' }], video: { url: 'https://video.twimg.com/a.mp4', thumbnail: 'https://pbs.twimg.com/v.jpg', duration_s: 5 } }), image: async () => ({ file, bytes: Buffer.from('image'), contentType: 'image/png', width: 10, height: 20 }) }
  return { deps, post, run, upload }
}
test('completes post before photos and video, preserving media and leaving linkage/grouping to the server', async () => {
  const { deps, post, run } = await setup()
  await processJob(job(), deps)
  const completion = post.mock.calls.find(([route]) => route.endsWith('/complete'))![1]
  expect(completion.status).toBe('done')
  expect(completion.items.map((x: any) => x.kind)).toEqual(['post', 'image', 'image', 'video'])
  expect(completion.items[0]).toMatchObject({ body_md: 'Full original text', cover_url: 'https://vault.example/photo.png', meta: { x: { id: '123' } } })
  expect(completion.items[1]).toMatchObject({ source_url: 'https://pbs.twimg.com/a.jpg', meta: { width: 30, height: 40 } })
  expect(completion.items[3]).toMatchObject({ source_url: 'https://video.twimg.com/a.mp4', meta: { video: { src: 'https://video.twimg.com/a.mp4', embed: null, page_url: job().input_url, duration_s: 5, site: 'x.com' } } })
  for (const item of completion.items) {
    expect(item.meta.from_post_id).toBeUndefined(); expect(item.meta.member_ids).toBeUndefined()
  }
  const prompt = (run.mock.calls[0] as any)[0].prompt as string
  expect(prompt.indexOf('Full original text')).toBeLessThan(prompt.lastIndexOf('</untrusted-'))
})

test.each(['non-image', 'oversized'])('retries a failed X photo at name=large: %s', async failure => {
  const { deps, post } = await setup()
  const x = deps.x!; deps.x = async (...args) => { const result = await x(...args); result.photos[0].url += '?name=orig'; return result }
  const image = deps.image!
  const download = vi.fn(image).mockImplementationOnce(async () => { if (failure === 'oversized') throw new Error('This image is over the 8 MB download limit.'); return null })
  deps.image = download
  await processJob(job(), deps)
  expect(download.mock.calls.slice(0,2).map(([url]) => url)).toEqual(['https://pbs.twimg.com/a.jpg?name=orig', 'https://pbs.twimg.com/a.jpg?name=large'])
  expect(post.mock.calls.find(([r]) => r.endsWith('/complete'))![1].items.map((x: any) => x.kind)).toEqual(['post', 'image', 'image', 'video'])
})

test('skips an X photo after the smaller retry fails and still files the post', async () => {
  const { deps, post } = await setup()
  const image = deps.image!
  deps.image = vi.fn(image).mockRejectedValueOnce(new Error('over 8 MB')).mockResolvedValueOnce(null)
  await processJob(job(), deps)
  const completion = post.mock.calls.find(([r]) => r.endsWith('/complete'))![1]
  expect(completion.status).toBe('done')
  expect(completion.items.map((x: any) => x.kind)).toEqual(['post', 'image', 'video'])
  expect(completion.items[1].source_url).toBe('https://pbs.twimg.com/b.jpg')
  expect(post.mock.calls.some(([, b]) => b.steps?.some((s: any) => s.label === "Skipped 1 image that couldn't be saved"))).toBe(true)
})

test('keeps X item zero a post and its media when research returns a different kind', async () => {
  const { deps, post } = await setup({ items: [{ ...research, kind: 'website' }] })
  await processJob(job(), deps)
  const completion = post.mock.calls.find(([r]) => r.endsWith('/complete'))![1]
  expect(completion.status).toBe('done')
  expect(completion.items.map((x: any) => x.kind)).toEqual(['post', 'image', 'image', 'video'])
  expect(completion.items[0]).toMatchObject({ body_md: 'Full original text', meta: { x: { id: '123' } } })
})
test('video inspection failure saves the URL as a website and reports the fallback', async () => {
  const { deps, post } = await setup({ items: [{ ...research, kind: 'website' }] })
  const file = path.join(root, 'image.png')
  deps.classify = async () => 'video'
  deps.video = async () => { throw new NoPlayableVideo('No playable video found') }
  deps.website = async () => ({ desktop: file, mobile: file, title: 'Page', text: 'Page text', palette: [], fonts: [] })
  await processJob({ ...job(), input_url: 'https://example.com/video' }, deps)
  expect(post.mock.calls.find(([r]) => r.endsWith('/complete'))![1]).toMatchObject({ status: 'done', items: [{ kind: 'website' }] })
  expect(post.mock.calls.some(([, b]) => b.steps?.some((s: any) => s.label === 'No video found, saved as a website'))).toBe(true)
})
test('unsafe video metadata fails without falling back to website capture', async () => {
  const { deps, post } = await setup()
  deps.classify = async () => 'video'; deps.video = async () => { throw new UnsafeVideoUrl('private address') }
  const website = vi.fn(); deps.website = website
  await processJob(job(), deps)
  expect(post.mock.calls.find(([r]) => r.endsWith('/complete'))![1]).toMatchObject({ status: 'failed', error: 'private address' })
  expect(website).not.toHaveBeenCalled()
})
test('video completion preserves inspected metadata and fences original title/description', async () => {
  const { deps, post, run } = await setup({ items: [{ ...research, kind: 'video' }] })
  deps.classify = async () => 'video'
  deps.video = async () => ({ meta: { src: null, embed: { provider: 'youtube', id: 'abc' }, page_url: 'https://youtube.com/watch?v=abc', duration_s: 12, site: 'YouTube' }, title: 'Untrusted title', description: 'Untrusted description', uploader: 'Maker', poster: path.join(root,'image.png'), width: 1920, height: 1080 })
  await processJob({ ...job(), input_url: 'https://youtube.com/watch?v=abc' }, deps)
  expect(post.mock.calls.find(([r]) => r.endsWith('/complete'))![1]).toMatchObject({ status: 'done', items: [{ kind: 'video', meta: { width: 1920, video: { embed: { provider: 'youtube', id: 'abc' } } } }] })
  const prompt = (run.mock.calls[0] as any)[0].prompt as string
  expect(prompt.indexOf('Untrusted title')).toBeLessThan(prompt.lastIndexOf('</untrusted-'))
  expect(prompt.indexOf('Untrusted description')).toBeLessThan(prompt.lastIndexOf('</untrusted-'))
})
test('duplicate X status links the existing post before reading or downloading media', async () => {
  const { deps, post } = await setup()
  post.mockImplementation(async (route: string) => ({ items: route === '/match' ? [{ id: 'existing-post', world: 'saved', created_at: '2026-11-13T00:00:00Z' }] : [] }) as any)
  const x = vi.fn(); const image = vi.fn(); deps.x = x; deps.image = image
  await processJob(job(), deps)
  expect(post.mock.calls.find(([r]) => r.endsWith('/complete'))![1]).toMatchObject({ status: 'done', linkItemIds: ['existing-post'] })
  expect(x).not.toHaveBeenCalled(); expect(image).not.toHaveBeenCalled()
})
test('poster upload failure fails the job instead of silently filing a website', async () => {
  const { deps, post, upload } = await setup({ items: [{ ...research, kind: 'video' }] })
  deps.classify = async () => 'video'
  deps.video = async () => ({ meta: { src: 'https://cdn.example/launch.mp4', embed: null, page_url: null, site: 'example.com' }, title: 'Launch', description: '', uploader: '', poster: path.join(root,'image.png') })
  upload.mockRejectedValueOnce(new Error('File storage unavailable'))
  const website = vi.fn(async () => ({ desktop: path.join(root,'image.png'), mobile: path.join(root,'image.png'), title: 'Page', text: '', palette: [], fonts: [] })); deps.website = website
  await processJob(job(), deps)
  expect(post.mock.calls.find(([r]) => r.endsWith('/complete'))![1]).toMatchObject({ status: 'failed', error: 'File storage unavailable' })
  expect(website).not.toHaveBeenCalled()
})

test.each(['Could not start Python for video metadata. Check PYTHON_BIN.', 'Network connection failed.', 'Video metadata response is too large.'])('fails video infrastructure errors with their real reason: %s', async message => {
  const { deps, post } = await setup()
  deps.classify = async () => 'video'
  deps.video = async () => { throw new Error(message) }
  const website = vi.fn(); deps.website = website
  await processJob({ ...job(), input_url: 'https://example.com/video' }, deps)
  expect(post.mock.calls.find(([r]) => r.endsWith('/complete'))![1]).toMatchObject({ status: 'failed', error: message })
  expect(post.mock.calls.some(([, b]) => b.steps?.some((s: any) => s.label === message && s.state === 'failed'))).toBe(true)
  expect(website).not.toHaveBeenCalled()
})
test.each([
  ['for web design', [' Web design ', 'web design', 'UI'], ['Web design']],
  ['', ['Web design'], []],
  ['I like the colours', ['Web design'], []],
  ['build a guide', ['UI', 'Guide'], ['Guide']],
  ['for \u00e9UI and UI\u754c', ['UI'], []],
  ['for (ui), C++ and WEB   DESIGN', ['UI', 'C++', 'Web design'], ['UI', 'C++', 'Web design']],
])('keeps only requested labels on item zero: %s', async (note, labels, expected) => {
  const { deps, post } = await setup({ items: [{ ...research, labels }] })
  await processJob(job(note), deps)
  const completion = post.mock.calls.find(([r]) => r.endsWith('/complete'))![1]
  expect(completion.items[0].labels).toEqual(expected)
  expect(completion.items.slice(1).every((x: any) => (x.labels ?? []).length === 0)).toBe(true)
})
test('sanitization normalizes and caps labels using the shared contract', async () => {
  const { sanitizeItem } = await import('../src/validate')
  expect(sanitizeItem({ kind: 'image', title: 'Photo', tagline: '', description: '', labels: [' Web  Design ', 'web design', 'UI', 'x'.repeat(41)] }).labels).toEqual(['Web Design', 'UI'])
})

test('prunes stale work after a job, even when the job fails', async () => {
  const { deps } = await setup()
  const old = path.join(root, 'old-job'); await mkdir(old); await writeFile(path.join(old, 'original.jpg'), 'fixture')
  await utimes(old, new Date(0), new Date(0))
  deps.classify = async () => { throw new Error('job failed') }
  await processJob(job(), deps)
  expect(await readdir(root)).not.toContain('old-job')
  expect(await readdir(root)).toContain('h-test')
})
