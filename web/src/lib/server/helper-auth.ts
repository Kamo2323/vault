import { timingSafeEqual } from 'node:crypto'
import { HttpError, route } from './http'

export function requireHelper(req: Request): void {
  const expected = process.env.VAULT_HELPER_TOKEN
  if (!expected || expected.length < 32) throw new HttpError(503, 'Helper token is not configured')
  const supplied = req.headers.get('authorization')?.match(/^Bearer (\S+)$/i)?.[1] ?? ''
  const a = Buffer.from(supplied), b = Buffer.from(expected)
  if (a.length !== b.length || !timingSafeEqual(a, b)) throw new HttpError(401, 'Invalid helper token')
}
export function helperRoute<A extends unknown[]>(fn: (req: Request, ...args: A) => Promise<Response>) {
  return route(async (req: Request, ...args: A) => { requireHelper(req); return fn(req, ...args) })
}
