import { z } from 'zod'
import { KINDS, type Kind, type ListQuery } from '../types'
import { getDb } from './db'
import { hostAllowed, localOnlyResponse, requestHost } from './access'

export const MAX_BODY_BYTES = 4 * 1024 * 1024

export class HttpError extends Error {
  constructor(public status: number, message: string) { super(message) }
}
export const ok = (body: unknown = { ok: true }) => Response.json(body)
/**
 * Next rewrites the request URL's host (127.0.0.1 becomes localhost), so also accept an
 * Origin whose host is the request's own Host header. A cross-site page can't forge that:
 * the browser sets Origin to the attacking page and Host to the vault.
 */
function sameOrigin(origin: string, req: Request): boolean {
  if (origin === new URL(req.url).origin) return true
  try { return new URL(origin).host === req.headers.get('host') } catch { return false }
}
export function route<A extends unknown[]>(fn: (req: Request, ...args: A) => Promise<Response>) {
  return async (req: Request, ...args: A): Promise<Response> => {
    // Sign-in off: answer only requests addressed to this computer (the proxy checks pages; this checks every API call)
    if (!hostAllowed(requestHost(req))) return localOnlyResponse()
    try {
      const origin = req.headers.get('origin')
      if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method) && origin && !sameOrigin(origin, req)) throw new HttpError(403, 'Origin not allowed')
      return await fn(req, ...args)
    } catch (error) {
      if (error instanceof HttpError) return Response.json({ error: error.message }, { status: error.status })
      if (error instanceof z.ZodError || error instanceof SyntaxError) return Response.json({ error: 'Invalid request' }, { status: 400 })
      console.error(error)
      return Response.json({ error: 'Request failed' }, { status: 500 })
    }
  }
}
export function cookie(req: Request, name: string): string | undefined {
  const value = req.headers.get('cookie')?.split(';').map(s => s.trim()).find(s => s.startsWith(name + '='))?.slice(name.length + 1)
  try { return value ? decodeURIComponent(value) : undefined } catch { return undefined }
}
export function setCookie(res: Response, req: Request, name: string, value: string, maxAge: number) {
  const secure = new URL(req.url).protocol === 'https:' || process.env.WEBAUTHN_ORIGIN?.startsWith('https:')
  res.headers.append('set-cookie', `${name}=${encodeURIComponent(value)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure ? '; Secure' : ''}`)
  return res
}
export type IdContext = { params: Promise<{ id: string }> }
export const deviceNameSchema = z.object({ deviceName: z.string().trim().min(1).max(100) })

export async function limitedBytes(req: Request, max: number): Promise<Uint8Array> {
  const tooLarge = () => new HttpError(413, 'Request exceeds 4 MB limit; shrink the payload and retry')
  if (Number(req.headers.get('content-length')) > max) throw tooLarge()
  const reader = req.body?.getReader()
  if (!reader) return new Uint8Array()
  const chunks: Uint8Array[] = []
  let size = 0
  try {
    while (true) {
      const { value, done } = await reader.read()
      if (done) break
      size += value.length
      if (size > max) { await reader.cancel(); throw tooLarge() }
      chunks.push(value)
    }
  } finally { reader.releaseLock() }
  const bytes = new Uint8Array(size)
  let offset = 0
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length }
  return bytes
}

export async function limitedJson(req: Request): Promise<unknown> {
  return JSON.parse(new TextDecoder().decode(await limitedBytes(req, MAX_BODY_BYTES)))
}

/** A dedicated compare-and-swap row serializes snapshot-based write checks.
 * Heartbeats only update row 1, so they never invalidate this revision.
 * Writers retry from a fresh snapshot if another writer changed row 2.
 */
export async function mutationVersion(): Promise<string> {
  const db = await getDb()
  await db.query('INSERT INTO helper_status (id) VALUES (2) ON CONFLICT (id) DO NOTHING')
  return String((await db.query('SELECT xmin::text AS version FROM helper_status WHERE id=2'))[0].version)
}

export function listQuery(req: Request) {
  return z.object({
    world: z.enum(['mine', 'saved']).optional(),
    kind: z.enum(KINDS as unknown as [Kind, ...Kind[]]).optional(),
    q: z.string().max(2000).optional(), group: z.string().max(200).optional(),
    label: z.string().max(100).optional(),
    include_members: z.enum(['1', 'true', '0', 'false']).optional(),
    limit: z.coerce.number().int().min(1).max(1000).optional(),
    offset: z.coerce.number().int().min(0).optional(),
  }).transform(({ include_members, ...rest }) => ({ ...rest, ...(include_members === undefined ? {} : { include_members: include_members === '1' || include_members === 'true' }) }))
    .parse(Object.fromEntries(new URL(req.url).searchParams)) as ListQuery
}
