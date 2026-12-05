/// <reference types="vite/client" />
// Sign-in off (the template's default) and sign-in on, side by side:
// the localhost-only host check, the Origin check on writes, and the helper token.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'
import { resetTestDb, useTestDb } from '@/lib/server/db'
import { isLocalHost } from '@/lib/server/access'
import { proxy } from '@/proxy'

const modules = import.meta.glob<Record<string, unknown>>('../src/app/api/**/route.ts', { eager: true })
type Handler = (req: Request, context: { params: Promise<{ id: string; path: string[] }> }) => Promise<Response>
const byPath = Object.fromEntries(Object.entries(modules).map(([file, exports]) => [file.split('/src/app')[1].replace('/route.ts', ''), exports]))
const handler = (path: string, method: string) => byPath[path][method] as Handler
const context = { params: Promise.resolve({ id: 'missing', path: ['missing'] }) }
const token = 'access-test-helper-token'.padEnd(32, '-')

function call(path: string, method = 'GET', headers: Record<string, string> = {}, body?: unknown) {
  const req = new Request('http://localhost:3411' + path, {
    method,
    headers: { 'content-type': 'application/json', host: 'localhost:3411', ...headers },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  })
  return handler(path, method)(req, context)
}
const signIn = (on: boolean) => vi.stubEnv('NEXT_PUBLIC_VAULT_CONFIG', JSON.stringify({ ownerName: 'Ana', signIn: on }))

beforeEach(async () => {
  await useTestDb()
  vi.stubEnv('VAULT_HELPER_TOKEN', token)
})
afterEach(() => {
  resetTestDb()
  vi.unstubAllEnvs()
})

describe('isLocalHost', () => {
  it('accepts this computer with or without a port', () => {
    for (const h of ['localhost', 'localhost:3411', '127.0.0.1', '127.0.0.1:80', '[::1]', '[::1]:3000', 'LOCALHOST:3000']) expect(isLocalHost(h), h).toBe(true)
  })
  it('refuses every other host, look-alikes included', () => {
    for (const h of [null, '', 'example.com', 'localhost.example.com', 'localhost.', '127.0.0.2', '127.0.0.1.nip.io', '0.0.0.0:3000', '[::2]', 'localhost:abc', 'evil.com:3411', '192.168.1.5:3411'])
      expect(isLocalHost(h), String(h)).toBe(false)
  })
})

describe('sign-in off (default)', () => {
  beforeEach(() => signIn(false))

  it('pages and the browser API work on localhost without a session', async () => {
    expect((await call('/api/counts')).status).toBe(200)
    expect((await call('/api/items')).status).toBe(200)
    expect((await call('/api/notebook')).status).toBe(200)
    expect(proxy(new NextRequest('http://localhost:3411/mine/skills', { headers: { host: 'localhost:3411' } })).headers.get('location')).toBeNull()
    expect(proxy(new NextRequest('http://127.0.0.1:3411/', { headers: { host: '127.0.0.1:3411' } })).status).toBe(200)
  })

  it('answers any other Host with a plain 403 page, pages and API alike', async () => {
    for (const host of ['vault.example.com', 'attacker.test:3411', 'localhost.attacker.test']) {
      const page = proxy(new NextRequest('http://localhost:3411/', { headers: { host } }))
      expect(page.status, host).toBe(403)
      expect(page.headers.get('content-type')).toContain('text/html')
      expect(await page.text()).toMatch(/only opens on the computer it runs on/)
      const api = await call('/api/counts', 'GET', { host })
      expect(api.status, host).toBe(403)
      // a helper call to the wrong host is refused before the token is even looked at
      expect((await call('/api/helper/heartbeat', 'POST', { host, authorization: 'Bearer ' + token }, {})).status).toBe(403)
    }
  })

  it('still refuses writes from another site', async () => {
    const res = await call('/api/notebook', 'PUT', { origin: 'https://attacker.test' }, { body_md: 'x', version: 0 })
    expect(res.status).toBe(403)
    expect(await res.json()).toEqual({ error: 'Origin not allowed' })
    // the same write from the vault's own page goes through
    expect((await call('/api/notebook', 'PUT', { origin: 'http://localhost:3411' }, { body_md: 'x', version: 0 })).status).toBe(200)
  })

  it('keeps the helper token check', async () => {
    expect((await call('/api/helper/heartbeat', 'POST', {}, {})).status).toBe(401)
    expect((await call('/api/helper/heartbeat', 'POST', { authorization: 'Bearer wrong' }, {})).status).toBe(401)
    expect((await call('/api/helper/items', 'GET')).status).toBe(401)
    expect((await call('/api/helper/items', 'GET', { authorization: 'Bearer ' + token })).status).toBe(200)
  })

  it('has no sign-in, enrolment, setup code or devices', async () => {
    expect(proxy(new NextRequest('http://localhost:3411/login', { headers: { host: 'localhost:3411' } })).headers.get('location')).toBe('http://localhost:3411/')
    expect(proxy(new NextRequest('http://localhost:3411/enroll', { headers: { host: 'localhost:3411' } })).headers.get('location')).toBe('http://localhost:3411/')
    expect((await call('/api/auth/login/options', 'POST', {}, {})).status).toBe(404)
    expect((await call('/api/auth/enroll/options', 'POST', {}, { setupCode: 'X', deviceName: 'Phone' })).status).toBe(404)
    expect((await call('/api/auth/request', 'POST', {}, { deviceName: 'Phone' })).status).toBe(404)
    expect((await call('/api/devices')).status).toBe(404)
    expect((await call('/api/helper/setup-code', 'POST', { authorization: 'Bearer ' + token }, {})).status).toBe(404)
    expect(await (await call('/api/auth/state')).json()).toMatchObject({ signInEnabled: false, signedIn: true })
  })
})

describe('sign-in on', () => {
  beforeEach(() => signIn(true))

  it('needs a session, on any host', async () => {
    expect((await call('/api/counts')).status).toBe(401)
    expect((await call('/api/counts', 'GET', { host: 'vault.example.com' })).status).toBe(401)
    const page = proxy(new NextRequest('https://vault.example.com/mine', { headers: { host: 'vault.example.com' } }))
    expect(page.headers.get('location')).toContain('/login?next=')
  })

  it('still refuses writes from another site, and keeps the helper token check', async () => {
    expect((await call('/api/notebook', 'PUT', { origin: 'https://attacker.test' }, { body_md: 'x', version: 0 })).status).toBe(403)
    expect((await call('/api/helper/heartbeat', 'POST', {}, {})).status).toBe(401)
    expect((await call('/api/helper/setup-code', 'POST', { authorization: 'Bearer ' + token }, {})).status).toBe(200)
  })

  it('serves sign-in', async () => {
    vi.stubEnv('WEBAUTHN_RP_ID', 'localhost')
    vi.stubEnv('WEBAUTHN_ORIGIN', 'http://localhost:3411')
    expect((await call('/api/auth/login/options', 'POST', {}, {})).status).toBe(200)
    expect(await (await call('/api/auth/state')).json()).toMatchObject({ signInEnabled: true, signedIn: false })
  })
})
