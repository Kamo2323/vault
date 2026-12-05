// Internet-only proof: deliberately imports neither VaultApi nor the helper loop.
import { mkdir, readdir, stat, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fetchXPost } from '../../src/jobs/x'
import { inspectVideo } from '../../src/jobs/video'
import { downloadImage } from '../../src/jobs/image'
import { classify } from '../../src/jobs/classify'

if (process.env.VAULT_URL !== 'http://localhost:3000') throw new Error('Set the localhost override before running this internet-only proof.')
const lines: string[] = []
let failures = 0
const log = (value: unknown) => { const line = typeof value === 'string' ? value : JSON.stringify(value); lines.push(line); console.log(line) }
async function proof(name: string, work: () => Promise<unknown>) {
  try { log({ proof: name, ok: true, result: await work() }) }
  catch (error) { failures++; log({ proof: name, ok: false, error: error instanceof Error ? error.message : String(error) }) }
}
log('Track H review internet-only proof. No VaultApi, helper loop, CLI, or vault requests. VAULT_URL=' + process.env.VAULT_URL)
await mkdir('.data', { recursive: true })
await proof('fetchXPost with photos and guarded image downloads', async () => {
  const post = await fetchXPost('https://x.com/SpaceX/status/1726386449170501783', {})
  if (!post.photos.length) throw new Error('Expected photos in this public post.')
  const images = []
  for (const [i, photo] of post.photos.entries()) {
    let image; let originalError: string | null = null; let retried = false
    const dir = path.resolve('.data/track-h-review-proof', `photo-${i}`)
    try { image = await downloadImage(photo.url, dir) } catch (error) { originalError = error instanceof Error ? error.message : String(error) }
    if (!image) {
      retried = true
      const smaller = new URL(photo.url); smaller.searchParams.set('name', 'large')
      image = await downloadImage(smaller.href, dir)
    }
    if (!image) throw new Error(`Photo ${i + 1} did not contain an image after retry.`)
    images.push({ bytes: image.bytes.length, width: image.width, height: image.height, retried, originalError })
  }
  return { id: post.meta.id, handle: post.meta.handle, text_chars: post.meta.text.length, photos: post.photos.length, images }
})
for (const [name, url] of [
  ['YouTube', 'https://www.youtube.com/watch?v=jNQXAC9IVRw'],
  ['Vimeo showcase', 'https://vimeo.com/showcase/123456/video/76979871'],
  ['direct MP4', 'https://interactive-examples.mdn.mozilla.net/media/cc0-videos/flower.mp4'],
]) {
  await proof('inspectVideo ' + name, async () => {
    const dir = path.resolve('.data/track-h-review-proof', name.replace(/\W/g, ''))
    const v = await inspectVideo(url, dir)
    return { input: url, meta: v.meta, title: v.title, description_chars: v.description.length, uploader: v.uploader, width: v.width, height: v.height, warning: v.warning ?? null, poster_bytes: v.poster ? (await stat(v.poster)).size : 0, remaining_files: await readdir(dir) }
  })
}
for (const [branch, url, note] of [
  ['github', 'https://github.com/vercel/next.js', ''],
  ['x', 'https://x.com/jack/status/20', ''],
  ['reel', 'https://www.youtube.com/shorts/jNQXAC9IVRw', ''],
  ['video', 'https://www.youtube.com/watch?v=jNQXAC9IVRw', ''],
  ['image', 'https://www.python.org/static/img/python-logo.png', ''],
  ['website', 'https://example.com', ''],
  ['video via note', 'https://example.com', 'save the video'],
]) await proof('classify ' + branch, async () => ({ input: url, note, kind: await classify(url, undefined, { note }) }))
await writeFile(path.resolve('.data/track-h-review-real-output.txt'), lines.join('\n') + '\n')
process.exitCode = failures ? 1 : 0
