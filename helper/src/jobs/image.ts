import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { imageSize } from 'image-size'
import { assertPublicUrl, fetchPublic } from '../network'
import { uploadImage } from '../limits'
export async function downloadImage(url: string, dir: string, opts: { guard?: typeof assertPublicUrl; signal?: AbortSignal; fetcher?: typeof fetchPublic } = {}): Promise<{ file: string; bytes: Buffer; width: number; height: number; contentType: string } | null> {
  const response = await (opts.fetcher ?? fetchPublic)(url, { signal: AbortSignal.any([AbortSignal.timeout(30_000), ...(opts.signal ? [opts.signal] : [])]) }, opts.guard)
  if (!response.ok) throw new Error(`Could not download this image (${response.status}).`)
  let contentType = response.headers.get('content-type')?.split(';')[0].toLowerCase() ?? ''
  if (!contentType.startsWith('image/')) { await response.body?.cancel(); return null }
  if (Number(response.headers.get('content-length')) > 8 * 1024 * 1024) { await response.body?.cancel(); throw new Error('This image is over the 8 MB download limit.') }
  const chunks: Uint8Array[] = []; let size = 0
  if (!response.body) throw new Error('This image was empty.')
  const reader = response.body.getReader()
  try {
    while (true) { const next = await reader.read(); if (next.done) break; size += next.value.byteLength; if (size > 8 * 1024 * 1024) throw new Error('This image is over the 8 MB download limit.'); chunks.push(next.value) }
  } finally { await reader.cancel() }
  const original = Buffer.concat(chunks)
  const reduced = await uploadImage(original, 'image.bin', contentType)
  const bytes = reduced.bytes; contentType = reduced.contentType
  let dimensions: ReturnType<typeof imageSize>
  try { dimensions = imageSize(bytes) } catch { throw new Error('This link did not contain a readable image.') }
  await mkdir(dir, { recursive: true }); const file = path.join(dir, `image.${dimensions.type ?? 'png'}`); await writeFile(file, bytes)
  return { file, bytes, width: dimensions.width, height: dimensions.height, contentType }
}
