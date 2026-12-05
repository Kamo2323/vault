/// <reference types="vite/client" />
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { resetTestDb, useTestDb } from '@/lib/server/db'
import { createApiKey } from '@/lib/server/auth'
import { base, session } from './fixtures'

// Discover every exported HTTP handler so new routes cannot silently escape this matrix.
const modules = import.meta.glob<Record<string, unknown>>('../../src/app/api/**/route.ts', { eager: true })
type Handler = (req: Request, context: { params: Promise<{ id: string; path: string[] }> }) => Promise<Response>
const routes = Object.entries(modules).flatMap(([file, exports]) => Object.entries(exports)
  .filter(([name]) => ['GET', 'POST', 'PATCH', 'DELETE', 'PUT', 'HEAD', 'OPTIONS'].includes(name))
  .map(([method, handler]) => ({ path: file.split('/src/app')[1].replace('/route.ts', ''), method, handler: handler as Handler })))
const publicStatuses: Record<string, number> = {
  'GET /api/auth/state': 200,
  'POST /api/auth/login/options': 200,
  'POST /api/auth/login/verify': 400,
  'POST /api/auth/enroll/options': 400,
  'POST /api/auth/enroll/verify': 400,
  'POST /api/auth/request': 200,
  'GET /api/auth/request': 403,
  'POST /api/auth/request/register/options': 403,
  'POST /api/auth/request/register/verify': 400,
  'POST /api/auth/logout': 200,
}
const token = 'route-matrix-helper-token'.padEnd(32, '-')
const context = { params: Promise.resolve({ id: 'missing', path: ['missing'] }) }
function req(row: typeof routes[number], headers: Record<string, string> = {}) {
  return new Request(base + row.path, { method: row.method, headers: { 'content-type': 'application/json', ...headers },
    ...(['GET', 'HEAD'].includes(row.method) ? {} : { body: JSON.stringify({ deviceName: 'Phone', setupCode: 'invalid', response: { id: 'missing' } }) }) })
}
beforeEach(async () => {
  await useTestDb()
  vi.stubEnv('VAULT_HELPER_TOKEN', token)
  vi.stubEnv('VERCEL', '')
  vi.stubEnv('WEBAUTHN_RP_ID', 'localhost')
  vi.stubEnv('WEBAUTHN_ORIGIN', base)
})
afterEach(() => { resetTestDb(); vi.unstubAllEnvs() })

it('every route and method rejects missing credentials, with explicit public auth exceptions', async () => {
  expect(routes.length).toBeGreaterThan(30)
  for (const row of routes) {
    const name = row.method + ' ' + row.path
    const res = await row.handler(req(row), context)
    expect(res.status, name).toBe(publicStatuses[name] ?? 401)
    expect(res.headers.get('content-type'), name).toContain('application/json')
  }
})
it('every session route rejects an add-only share key', async () => {
  const { key } = await createApiKey('Phone')
  for (const row of routes.filter(r => !r.path.startsWith('/api/helper/') && r.path !== '/api/share' && !(r.method + ' ' + r.path in publicStatuses))) {
    expect((await row.handler(req(row, { authorization: 'Bearer ' + key }), context)).status, row.method + ' ' + row.path).toBe(401)
  }
})
it('every helper route rejects session cookies and share keys and returns 503 without configuration', async () => {
  const cookie = await session()
  const { key } = await createApiKey('Phone')
  const alternatives: Record<string, string>[] = [{ cookie }, { authorization: 'Bearer ' + key }]
  for (const row of routes.filter(r => r.path.startsWith('/api/helper/'))) {
    for (const credentials of alternatives) {
      expect((await row.handler(req(row, credentials), context)).status, row.path).toBe(401)
    }
    vi.stubEnv('VAULT_HELPER_TOKEN', '')
    expect((await row.handler(req(row), context)).status, row.path).toBe(503)
    vi.stubEnv('VAULT_HELPER_TOKEN', token)
  }
})
it('share rejects helper tokens and session cookies', async () => {
  const row = routes.find(r => r.path === '/api/share')!
  const alternatives: Record<string, string>[] = [{ authorization: 'Bearer ' + token }, { cookie: await session() }]
  for (const credentials of alternatives) {
    expect((await row.handler(req(row, credentials), context)).status).toBe(401)
  }
})
it('every POST route rejects a foreign Origin before any operation', async () => {
  for (const row of routes.filter(r => r.method === 'POST')) {
    const res = await row.handler(req(row, { origin: 'https://foreign.example' }), context)
    expect(res.status, row.path).toBe(403)
    expect(await res.json(), row.path).toEqual({ error: 'Origin not allowed' })
  }
})
