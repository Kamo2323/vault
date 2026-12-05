import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { randomInt } from 'node:crypto'
import { verifyAuthenticationResponse, verifyRegistrationResponse } from '@simplewebauthn/server'
import { getDb, resetTestDb, useTestDb } from '@/lib/server/db'
import { createSession, mintSetupCode } from '@/lib/server/auth'
import { POST as enrollOptions } from '@/app/api/auth/enroll/options/route'
import { POST as enrollVerify } from '@/app/api/auth/enroll/verify/route'
import { POST as loginOptions } from '@/app/api/auth/login/options/route'
import { POST as loginVerify } from '@/app/api/auth/login/verify/route'
import { POST as newRequest } from '@/app/api/auth/request/route'
import { POST as registerOptions } from '@/app/api/auth/request/register/options/route'
import { POST as registerVerify } from '@/app/api/auth/request/register/verify/route'
import { POST as approve } from '@/app/api/devices/requests/[id]/approve/route'
import { POST as deny } from '@/app/api/devices/requests/[id]/deny/route'
import { cookieOf, credential, request, session } from './fixtures'

vi.mock('node:crypto', async original => {
  const actual = await original<typeof import('node:crypto')>()
  return { ...actual, randomInt: vi.fn(actual.randomInt) }
})
vi.mock('@simplewebauthn/server', () => ({
  generateRegistrationOptions: vi.fn(async () => ({ challenge: 'registration-challenge' })),
  generateAuthenticationOptions: vi.fn(async () => ({ challenge: 'authentication-challenge' })),
  verifyRegistrationResponse: vi.fn(), verifyAuthenticationResponse: vi.fn(),
}))
const params = (id: string) => ({ params: Promise.resolve({ id }) })
beforeEach(async () => {
  await useTestDb()
  const actual = await vi.importActual<typeof import('node:crypto')>('node:crypto')
  vi.mocked(randomInt).mockImplementation(actual.randomInt)
  vi.stubEnv('VERCEL', '')
  vi.stubEnv('WEBAUTHN_RP_ID', 'vault.example')
  vi.stubEnv('WEBAUTHN_ORIGIN', 'https://vault.example')
  vi.mocked(verifyRegistrationResponse).mockResolvedValue({ verified: true, registrationInfo: { credential: { id: 'registered', publicKey: new Uint8Array([1, 2]), counter: 1 } } } as never)
  vi.mocked(verifyAuthenticationResponse).mockResolvedValue({ verified: true, authenticationInfo: { newCounter: 2 } } as never)
})
afterEach(() => { resetTestDb(); vi.unstubAllEnvs(); vi.restoreAllMocks(); vi.clearAllMocks() })

it('WebAuthn verification binds challenge, configured origin, rpID and user verification', async () => {
  const setup = await mintSetupCode()
  const opts = await enrollOptions(request('/api/auth/enroll/options', { setupCode: setup.code, deviceName: 'PC' }))
  expect((await enrollVerify(request('/api/auth/enroll/verify', { response: {} }, cookieOf(opts, 'vault_challenge')))).status).toBe(200)
  expect(verifyRegistrationResponse).toHaveBeenCalledWith(expect.objectContaining({ expectedChallenge: 'registration-challenge', expectedOrigin: 'https://vault.example', expectedRPID: 'vault.example', requireUserVerification: true }))
  const login = await loginOptions(request('/api/auth/login/options'))
  const req = () => request('/api/auth/login/verify', { response: { id: 'registered' } }, cookieOf(login, 'vault_challenge'))
  expect((await loginVerify(req())).status).toBe(200)
  expect(verifyAuthenticationResponse).toHaveBeenCalledWith(expect.objectContaining({ expectedChallenge: 'authentication-challenge', expectedOrigin: 'https://vault.example', expectedRPID: 'vault.example', requireUserVerification: true }))
  expect((await loginVerify(req())).status).toBe(400)
  expect(verifyAuthenticationResponse).toHaveBeenCalledTimes(1)
})
it('wrong-purpose and expired challenges are 400 without invoking verification', async () => {
  await credential()
  const login = await loginOptions(request('/api/auth/login/options'))
  expect((await enrollVerify(request('/api/auth/enroll/verify', { response: {} }, cookieOf(login, 'vault_challenge')))).status).toBe(400)
  await (await getDb()).query("UPDATE challenges SET expires_at=now()-interval '1 second'")
  expect((await loginVerify(request('/api/auth/login/verify', { response: { id: 'cred-1' } }, cookieOf(login, 'vault_challenge')))).status).toBe(400)
  expect(verifyRegistrationResponse).not.toHaveBeenCalled()
  expect(verifyAuthenticationResponse).not.toHaveBeenCalled()
})
it.each(['WEBAUTHN_RP_ID', 'WEBAUTHN_ORIGIN'])('Vercel refuses missing %s with a clear server error', async name => {
  vi.stubEnv('VERCEL', '1')
  vi.stubEnv(name, '')
  const log = vi.spyOn(console, 'error').mockImplementation(() => {})
  expect((await loginOptions(request('/api/auth/login/options'))).status).toBe(500)
  expect(log).toHaveBeenCalledWith(expect.objectContaining({ message: expect.stringContaining(name) }))
})
it('device-request creation caps pending requests at five under concurrency', async () => {
  const results = await Promise.all(Array.from({ length: 6 }, () => newRequest(request('/api/auth/request', { deviceName: 'Phone' }))))
  expect(results.map(r => r.status).sort()).toEqual([200, 200, 200, 200, 200, 429])
  expect(await results.find(r => r.status === 429)!.json()).toEqual({ error: 'Too many pending requests. Approve or wait 10 minutes.' })
  expect(await (await getDb()).query("SELECT id FROM device_requests WHERE status='pending'")).toHaveLength(5)
})
it('pending device codes are unique and collisions are retried', async () => {
  vi.mocked(randomInt as (min: number, max: number) => number).mockReturnValueOnce(123456).mockReturnValueOnce(123456).mockReturnValueOnce(234567)
  const a = await (await newRequest(request('/api/auth/request', { deviceName: 'A' }))).json()
  const b = await (await newRequest(request('/api/auth/request', { deviceName: 'B' }))).json()
  expect([a.code, b.code]).toEqual(['123456', '234567'])
})
it('request creation removes expired requests and does not count denied, used or approved requests', async () => {
  const db = await getDb()
  await db.query("INSERT INTO device_requests (id,code,device_name,secret_hash,status,expires_at) SELECT x::text,'000000','Old','hash',CASE WHEN x=1 THEN 'expired' WHEN x=2 THEN 'denied' WHEN x=3 THEN 'used' ELSE 'approved' END,CASE WHEN x=1 THEN now()-interval '1 second' ELSE now()+interval '1 minute' END FROM generate_series(1,6) x")
  expect((await newRequest(request('/api/auth/request', { deviceName: 'New' }))).status).toBe(200)
  expect(await db.query('SELECT id FROM device_requests WHERE expires_at<=now()')).toHaveLength(0)
})
it('creation statements remove expired sessions, challenges and setup codes', async () => {
  const db = await getDb()
  await credential()
  await db.query("INSERT INTO sessions (id_hash,credential_id,expires_at) VALUES ('old','cred-1',now()-interval '1 second')")
  await db.query("INSERT INTO challenges (id,challenge,purpose,expires_at) VALUES ('old','old','login',now()-interval '1 second')")
  await db.query("INSERT INTO setup_codes (code_hash,expires_at) VALUES ('old',now()-interval '1 second')")
  const setup = await mintSetupCode()
  const created = await createSession('cred-1', 'test')
  const device = await (await newRequest(request('/api/auth/request', { deviceName: 'Phone' }))).json()
  await loginOptions(request('/api/auth/login/options'))
  for (const table of ['sessions', 'challenges', 'setup_codes', 'device_requests']) {
    expect(await db.query(`SELECT expires_at FROM ${table} WHERE expires_at<=now()`)).toHaveLength(0)
    const rows = await db.query(`SELECT expires_at > now() + interval '${table === 'sessions' ? '29 days' : '9 minutes'}' AS valid FROM ${table}`)
    expect(rows).toEqual([{ valid: true }])
  }
  expect(new Date(setup.expiresAt).getTime()).toBeGreaterThan(1_700_000_000_000)
  expect(created.expiresAt.getTime()).toBeGreaterThan(1_700_000_000_000)
  expect(new Date(device.expiresAt).getTime()).toBeGreaterThan(1_700_000_000_000)
})
it('expiry creation uses database intervals rather than client timestamps', async () => {
  const db = await getDb()
  await credential()
  const query = vi.spyOn(db, 'query')
  await mintSetupCode()
  await createSession('cred-1', 'test')
  await newRequest(request('/api/auth/request', { deviceName: 'Phone' }))
  await loginOptions(request('/api/auth/login/options'))
  for (const table of ['sessions', 'challenges', 'setup_codes', 'device_requests']) {
    const creation = query.mock.calls.find(([sql]) => sql.includes('INSERT INTO ' + table))!
    expect(creation[0], table).toMatch(/now\(\)\s*\+\s*interval/)
    expect(creation[0], table).toContain('DELETE FROM ' + table)
  }
})
it.each(['denied', 'expired'])('%s requests cannot register at options or verify', async status => {
  const owner = await session()
  const res = await newRequest(request('/api/auth/request', { deviceName: 'Phone' }))
  const { id } = await res.json()
  const cookie = cookieOf(res, 'vault_request')
  await approve(request('/api/devices/requests/x/approve', undefined, owner), params(id))
  const opts = await registerOptions(request('/api/auth/request/register/options', undefined, cookie))
  if (status === 'expired') await (await getDb()).query("UPDATE device_requests SET expires_at=now()-interval '1 second'")
  else await (await getDb()).query("UPDATE device_requests SET status='denied'")
  expect((await registerOptions(request('/api/auth/request/register/options', undefined, cookie))).status).toBe(403)
  expect((await registerVerify(request('/api/auth/request/register/verify', { response: {} }, cookie + '; ' + cookieOf(opts, 'vault_challenge')))).status).toBe(403)
  expect(await (await getDb()).query("SELECT id FROM credentials WHERE id='registered'")).toHaveLength(0)
})
it('wrong request secret cannot verify; approval cannot be reused; successful registration clears cookie', async () => {
  const owner = await session()
  const res = await newRequest(request('/api/auth/request', { deviceName: 'Phone' }))
  const { id } = await res.json()
  const cookie = cookieOf(res, 'vault_request')
  expect((await approve(request('/api/devices/requests/x/approve', undefined, owner), params(id))).status).toBe(200)
  expect((await approve(request('/api/devices/requests/x/approve', undefined, owner), params(id))).status).toBe(404)
  expect((await deny(request('/api/devices/requests/x/deny', undefined, owner), params(id))).status).toBe(404)
  const opts = await registerOptions(request('/api/auth/request/register/options', undefined, cookie))
  expect((await registerVerify(request('/api/auth/request/register/verify', { response: {} }, 'vault_request=wrong; ' + cookieOf(opts, 'vault_challenge')))).status).toBe(403)
  const retry = await registerOptions(request('/api/auth/request/register/options', undefined, cookie))
  const result = await registerVerify(request('/api/auth/request/register/verify', { response: {} }, cookie + '; ' + cookieOf(retry, 'vault_challenge')))
  expect(result.status).toBe(200)
  expect(result.headers.getSetCookie()).toContainEqual(expect.stringMatching(/^vault_request=;.*Max-Age=0/))
  expect((await (await getDb()).query('SELECT status FROM device_requests WHERE id=$1', [id]))[0].status).toBe('used')
  expect(await (await getDb()).query('SELECT id_hash FROM sessions WHERE credential_id=$1', ['registered'])).toHaveLength(1)
})
