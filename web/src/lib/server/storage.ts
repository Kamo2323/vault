import { mkdir, writeFile, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { randomBytes } from 'node:crypto'
import { put } from '@vercel/blob'
import { HttpError, MAX_BODY_BYTES } from './http'

export const MAX_UPLOAD = MAX_BODY_BYTES
export async function saveFile(name: string, contentType: string, bytes: Uint8Array): Promise<string> {
  if (bytes.byteLength > MAX_UPLOAD) throw new HttpError(413, 'File exceeds 4 MB limit; shrink the file and retry')
  contentType = contentType.split(';')[0].trim().toLowerCase()
  const allowedType = /^image\/[a-z0-9.+-]+$/.test(contentType) || contentType === 'video/mp4' || contentType === 'application/pdf'
  if (!allowedType) contentType = 'application/octet-stream'
  const clean = name.split(/[\\/]/).pop()!.replace(/[^a-zA-Z0-9._-]/g, '-').replace(/^\.+/, '').slice(-120) || 'upload'
  if (process.env.BLOB_READ_WRITE_TOKEN) {
    return (await put(clean, Buffer.from(bytes), { access: 'public', addRandomSuffix: true, contentType })).url
  }
  // Vercel's filesystem is read-only and per-instance: never fall back to local files there.
  if (process.env.VERCEL) throw new HttpError(503, 'File storage is not set up: connect a Vercel Blob store to this project')
  const file = randomBytes(16).toString('hex') + '-' + clean + (allowedType ? '' : '.bin')
  await mkdir(/* turbopackIgnore: true */ uploadsDir(), { recursive: true })
  await writeFile(join(/* turbopackIgnore: true */ uploadsDir(), file), bytes, { flag: 'wx' })
  return '/api/files/' + file
}
export async function localFile(path: string[]): Promise<Response> {
  if (process.env.BLOB_READ_WRITE_TOKEN || path.length !== 1 || !/^[a-f0-9]{32}-[A-Za-z0-9._-]+$/.test(path[0])) throw new HttpError(404, 'File not found')
  let bytes: Buffer
  try { bytes = await readFile(join(/* turbopackIgnore: true */ uploadsDir(), path[0])) }
  catch (e) { if ((e as NodeJS.ErrnoException).code === 'ENOENT') throw new HttpError(404, 'File not found'); throw e }
  const ext = path[0].split('.').pop()?.toLowerCase() ?? ''
  const types: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', avif: 'image/avif', svg: 'image/svg+xml', mp4: 'video/mp4', pdf: 'application/pdf' }
  return new Response(new Uint8Array(bytes), { headers: { 'content-type': types[ext] ?? 'application/octet-stream', 'x-content-type-options': 'nosniff', 'content-security-policy': "default-src 'none'; sandbox", 'cache-control': 'private, no-store' } })
}

// Local dev files live OUTSIDE web/ (repo-root .data/) so Next's file watcher doesn't rebuild and
// reload open pages every time something is written. Override with UPLOADS_DIR.
function uploadsDir(): string {
  return process.env.UPLOADS_DIR || '../.data/uploads'
}
