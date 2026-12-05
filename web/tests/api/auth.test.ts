import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { getDb, resetTestDb, useTestDb } from '@/lib/server/db'
import { createApiKey, getSession, mintSetupCode, verifyApiKey } from '@/lib/server/auth'
import { POST as enrollOptions } from '@/app/api/auth/enroll/options/route'
import { POST as enrollVerify } from '@/app/api/auth/enroll/verify/route'
import { POST as loginOptions } from '@/app/api/auth/login/options/route'
import { POST as loginVerify } from '@/app/api/auth/login/verify/route'
import { GET as devices } from '@/app/api/devices/route'
import { POST as newRequest, GET as pollRequest } from '@/app/api/auth/request/route'
import { POST as registerOptions } from '@/app/api/auth/request/register/options/route'
import { POST as registerVerify } from '@/app/api/auth/request/register/verify/route'
import { POST as approve } from '@/app/api/devices/requests/[id]/approve/route'
import { POST as deny } from '@/app/api/devices/requests/[id]/deny/route'
import { DELETE as remove } from '@/app/api/devices/credentials/[id]/route'
import { DELETE as revoke } from '@/app/api/keys/[id]/route'
import { POST as logout } from '@/app/api/auth/logout/route'
import { proxy } from '@/proxy'
import { route } from '@/lib/server/http'
import { NextRequest } from 'next/server'
import { verifyRegistrationResponse, verifyAuthenticationResponse } from '@simplewebauthn/server'
import { cookieOf, request, session } from './fixtures'

vi.mock('@simplewebauthn/server', async importOriginal => ({
  ...await importOriginal<typeof import('@simplewebauthn/server')>(),
  verifyRegistrationResponse: vi.fn(), verifyAuthenticationResponse: vi.fn(),
}))
beforeEach(async () => {
  await useTestDb()
  vi.mocked(verifyRegistrationResponse).mockResolvedValue({ verified: true, registrationInfo: { credential: { id: 'registered', publicKey: new Uint8Array([1,2,3]), counter: 1, transports: ['internal'] } } } as never)
  vi.mocked(verifyAuthenticationResponse).mockResolvedValue({ verified: true, authenticationInfo: { newCounter: 4 } } as never)
})
afterEach(() => { resetTestDb(); vi.clearAllMocks() })
const params = (id: string) => ({ params: Promise.resolve({ id }) })
async function enrollment() {
  const setup = await mintSetupCode()
  const options = await enrollOptions(request('/api/auth/enroll/options', { setupCode: setup.code, deviceName: 'My PC' }))
  expect(options.status).toBe(200)
  const response = await enrollVerify(request('/api/auth/enroll/verify', { response: { id: 'registered' } }, cookieOf(options, 'vault_challenge')))
  return { setup, options, response }
}
it('setup code enroll creates credential + hashed session and consumes setup code', async () => {
  const { response, setup } = await enrollment()
  expect(response.status).toBe(200)
  const cookie = cookieOf(response, 'vault_session')
  expect(await getSession(cookie.split('=')[1])).toEqual({ credentialId: 'registered', deviceName: 'My PC' })
  const db = await getDb()
  expect((await db.query('SELECT * FROM setup_codes'))[0].used_at).toBeTruthy()
  expect((await db.query('SELECT * FROM sessions'))[0].id_hash).not.toBe(cookie.split('=')[1])
  expect((await enrollOptions(request('/api/auth/enroll/options', { setupCode: setup.code, deviceName: 'Again' }))).status).toBe(400)
})
it('expired or reused setup code is rejected (400), verification cannot replay', async () => {
  const setup = await mintSetupCode()
  await (await getDb()).query("UPDATE setup_codes SET expires_at = now() - interval '1 minute'")
  expect((await enrollOptions(request('/api/auth/enroll/options', { setupCode: setup.code, deviceName: 'PC' }))).status).toBe(400)
  const { options } = await enrollment()
  expect((await enrollVerify(request('/api/auth/enroll/verify', { response: {} }, cookieOf(options, 'vault_challenge')))).status).toBe(400)
})
it('login verify updates counter and sets cookie, logout invalidates it', async () => {
  await enrollment()
  const options = await loginOptions(request('/api/auth/login/options'))
  expect((await options.clone().json()).userVerification).toBe('required')
  const result = await loginVerify(request('/api/auth/login/verify', { response: { id: 'registered' } }, cookieOf(options, 'vault_challenge')))
  expect(result.status).toBe(200)
  expect(Number((await (await getDb()).query('SELECT counter FROM credentials'))[0].counter)).toBe(4)
  const cookie = cookieOf(result, 'vault_session')
  await logout(request('/api/auth/logout', undefined, cookie))
  expect(await getSession(cookie.split('=')[1])).toBeNull()
})
it('device request flow: pending -> approve -> register -> used', async () => {
  const owner = await session()
  const res = await newRequest(request('/api/auth/request', { deviceName: 'Phone' }))
  const { id, code } = await res.json()
  expect(code).toMatch(/^\d{6}$/)
  const cookie = cookieOf(res, 'vault_request')
  expect((await (await pollRequest(request('/api/auth/request', undefined, cookie, 'GET'))).json()).status).toBe('pending')
  expect((await registerOptions(request('/api/auth/request/register/options', undefined, cookie))).status).toBe(403)
  expect((await approve(request('/api/devices/requests/x/approve', undefined, owner), params(id))).status).toBe(200)
  const options = await registerOptions(request('/api/auth/request/register/options', undefined, cookie))
  expect(options.status).toBe(200)
  const verified = await registerVerify(request('/api/auth/request/register/verify', { response: {} }, cookie + '; ' + cookieOf(options, 'vault_challenge')))
  expect(verified.status).toBe(200)
  expect((await (await pollRequest(request('/api/auth/request', undefined, cookie, 'GET'))).json()).status).toBe('used')
})
it('device requests can be denied and expire after ten minutes', async () => {
  const owner = await session()
  const res = await newRequest(request('/api/auth/request', { deviceName: 'Other' }))
  const { id } = await res.json()
  const cookie = cookieOf(res, 'vault_request')
  await deny(request('/api/devices/requests/x/deny', undefined, owner), params(id))
  expect((await (await pollRequest(request('/api/auth/request', undefined, cookie, 'GET'))).json()).status).toBe('denied')
  const expired = await newRequest(request('/api/auth/request', { deviceName: 'Expired' }))
  await (await getDb()).query("UPDATE device_requests SET expires_at = now() - interval '1 second' WHERE status = 'pending'")
  expect((await (await pollRequest(request('/api/auth/request', undefined, cookieOf(expired, 'vault_request'), 'GET'))).json()).status).toBe('expired')
})
it('register/options refuses without matching vault_request cookie (403)', async () => {
  expect((await registerOptions(request('/api/auth/request/register/options'))).status).toBe(403)
  expect((await registerOptions(request('/api/auth/request/register/options', undefined, 'vault_request=wrong'))).status).toBe(403)
})
it('deleting last credential is 409; revoked credentials lose sessions', async () => {
  const owner = await session()
  expect((await remove(request('/api/devices/credentials/cred-1', undefined, owner, 'DELETE'), params('cred-1'))).status).toBe(409)
  const second = await session('cred-2')
  expect((await remove(request('/api/devices/credentials/cred-1', undefined, second, 'DELETE'), params('cred-1'))).status).toBe(200)
  expect(await getSession(owner.split('=')[1])).toBeNull()
})
it('api key: created once, verify ok, revoked -> null', async () => {
  const owner = await session()
  const key = await createApiKey('Shortcut')
  expect(key.key).toMatch(/^vk_[A-Za-z0-9_-]{32}$/)
  expect(await verifyApiKey(key.key)).toEqual({ id: key.id })
  const listed = await (await devices(request('/api/devices', undefined, owner, 'GET'))).json()
  expect(listed.keys[0].key).toBeUndefined()
  expect(listed.keys[0].key_hash).toBeUndefined()
  await revoke(request('/api/keys/x', undefined, owner, 'DELETE'), params(key.id))
  expect(await verifyApiKey(key.key)).toBeNull()
})
it('GET /api/devices without session -> 401; expired session -> null', async () => {
  expect((await devices(request('/api/devices', undefined, '', 'GET'))).status).toBe(401)
  const owner = await session()
  await (await getDb()).query("UPDATE sessions SET expires_at = now() - interval '1 second'")
  expect(await getSession(owner.split('=')[1])).toBeNull()
})
it('proxy redirects protected pages and permits auth and public assets', () => {
  expect(proxy(new NextRequest('http://localhost:3000/mine/skills')).headers.get('location')).toContain('/login?next=')
  for (const path of ['/login', '/enroll', '/api/items', '/seed/image.png', '/_next/static/x']) {
    expect(proxy(new NextRequest('http://localhost:3000' + path)).headers.get('location')).toBeNull()
  }
})
it('unexpected route errors remain JSON without exposing internal details', async () => {
  const handler = route(async () => { throw new Error('private database detail') })
  const res = await handler(request('/api/test'))
  expect(res.status).toBe(500)
  expect(await res.json()).toEqual({ error: 'Request failed' })
})
