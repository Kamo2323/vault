import { getDb } from '@/lib/server/db'
import { createSession } from '@/lib/server/auth'

export const base = 'http://localhost:3000'
export function request(path: string, body?: unknown, cookie = '', method = 'POST') {
  return new Request(base + path, { method, headers: { 'content-type': 'application/json', cookie }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) })
}
export function cookieOf(response: Response, name: string) {
  return response.headers.getSetCookie().find(c => c.startsWith(name + '='))?.split(';')[0] ?? ''
}
export async function credential(id = 'cred-1') {
  await (await getDb()).query("INSERT INTO credentials (id, public_key, device_name) VALUES ($1, 'AQID', 'PC')", [id])
  return id
}
export async function session(id = 'cred-1') {
  await credential(id)
  const { token } = await createSession(id, 'vitest')
  return `vault_session=${token}`
}
