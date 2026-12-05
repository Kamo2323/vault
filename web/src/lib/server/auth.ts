import { createHash, randomBytes, randomInt } from 'node:crypto'
import { cookies, headers } from 'next/headers'
import { notFound } from 'next/navigation'
import { redirect } from 'next/navigation'
import { generateRegistrationOptions, verifyRegistrationResponse, generateAuthenticationOptions, verifyAuthenticationResponse } from '@simplewebauthn/server'
import type { RegistrationResponseJSON, AuthenticationResponseJSON, AuthenticatorTransport } from '@simplewebauthn/server'
import { z } from 'zod'
import { getDb, iso, isoOrNull, json, newId } from './db'
import { cookie, setCookie, HttpError, ok, deviceNameSchema, mutationVersion } from './http'
import { isLocalHost, signInEnabled } from './access'
import { OWNER } from '../shared/owner-client'

export interface Session { credentialId: string; deviceName: string }
export const hash = (value: string) => createHash('sha256').update(value).digest('hex')
const secret = () => randomBytes(32).toString('base64url')
export async function createSession(credentialId: string, userAgent: string): Promise<{ token: string; expiresAt: Date }> {
  const token = secret()
  const rows = await (await getDb()).query(`WITH expired AS (DELETE FROM sessions WHERE expires_at <= now())
    INSERT INTO sessions (id_hash, credential_id, user_agent, expires_at) VALUES ($1,$2,$3,now() + interval '30 days') RETURNING expires_at`, [hash(token), credentialId, userAgent])
  return { token, expiresAt: new Date(iso(rows[0].expires_at)) }
}
export async function getSession(token: string | undefined): Promise<Session | null> {
  if (!token) return null
  const rows = await (await getDb()).query(`UPDATE sessions s SET last_seen_at = now() FROM credentials c
    WHERE s.id_hash = $1 AND s.expires_at > now() AND c.id = s.credential_id RETURNING c.id, c.device_name`, [hash(token)])
  return rows[0] ? { credentialId: String(rows[0].id), deviceName: String(rows[0].device_name) } : null
}
/** The stand-in session while sign-in is off: everyone who reaches the vault is on this computer. */
export const LOCAL_SESSION: Session = { credentialId: 'local', deviceName: 'This computer' }
/** Sign-in pages, device approval and setup codes exist only with sign-in on. */
export function requireSignInOn(): void {
  if (!signInEnabled()) throw new HttpError(404, 'Sign-in is turned off for this vault')
}
export async function requireSession(): Promise<Session> {
  if (!signInEnabled()) {
    // The proxy already refused other hosts; checked again here in case a page is reached some other way
    if (!isLocalHost((await headers()).get('host'))) notFound()
    return LOCAL_SESSION
  }
  const session = await getSession((await cookies()).get('vault_session')?.value)
  if (!session) redirect('/login')
  return session
}
export async function requireApiSession(req: Request): Promise<Session | Response> {
  // Sign-in off: route() has already refused any host but this computer's
  if (!signInEnabled()) return LOCAL_SESSION
  return await getSession(cookie(req, 'vault_session')) ?? Response.json({ error: 'Sign in required' }, { status: 401 })
}
export async function mintSetupCode(): Promise<{ code: string; expiresAt: string }> {
  requireSignInOn()
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  const chars = Array.from({ length: 8 }, () => alphabet[randomInt(alphabet.length)]).join('')
  const code = chars.slice(0, 4) + '-' + chars.slice(4)
  const rows = await (await getDb()).query(`WITH expired AS (DELETE FROM setup_codes WHERE expires_at <= now())
    INSERT INTO setup_codes (code_hash, expires_at) VALUES ($1,now() + interval '10 minutes') RETURNING expires_at`, [hash(code)])
  return { code, expiresAt: iso(rows[0].expires_at) }
}
export async function createApiKey(name: string): Promise<{ id: string; name: string; key: string }> {
  name = z.string().trim().min(1).max(100).parse(name)
  const id = newId(), key = 'vk_' + randomBytes(24).toString('base64url')
  await (await getDb()).query('INSERT INTO api_keys (id, name, key_hash) VALUES ($1,$2,$3)', [id, name, hash(key)])
  return { id, name, key }
}
export async function verifyApiKey(bearer: string): Promise<{ id: string } | null> {
  if (!/^vk_[A-Za-z0-9_-]{32}$/.test(bearer)) return null
  const rows = await (await getDb()).query('UPDATE api_keys SET last_used_at = now() WHERE key_hash = $1 AND revoked_at IS NULL RETURNING id', [hash(bearer)])
  return rows[0] ? { id: String(rows[0].id) } : null
}
function relyingParty(req: Request) {
  if (process.env.VERCEL) {
    for (const name of ['WEBAUTHN_RP_ID', 'WEBAUTHN_ORIGIN']) {
      if (!process.env[name]) throw new Error(`${name} must be configured on Vercel`)
    }
  }
  const url = new URL(req.url)
  return { rpID: process.env.WEBAUTHN_RP_ID || url.hostname, origin: process.env.WEBAUTHN_ORIGIN || url.origin }
}
async function challengeResponse(req: Request, options: { challenge: string }, purpose: string, context: object) {
  const id = secret()
  await (await getDb()).query(`WITH expired AS (DELETE FROM challenges WHERE expires_at <= now())
    INSERT INTO challenges (id, challenge, purpose, context, expires_at) VALUES ($1,$2,$3,$4::jsonb,now() + interval '10 minutes')`, [hash(id), options.challenge, purpose, JSON.stringify(context)])
  return setCookie(ok(options), req, 'vault_challenge', id, 600)
}
async function takeChallenge(req: Request, purpose: string) {
  const token = cookie(req, 'vault_challenge')
  if (!token) throw new HttpError(400, 'Challenge expired; try again')
  const rows = await (await getDb()).query('DELETE FROM challenges WHERE id = $1 AND purpose = $2 AND expires_at > now() RETURNING *', [hash(token), purpose])
  if (!rows[0]) throw new HttpError(400, 'Challenge expired; try again')
  return { challenge: String(rows[0].challenge), context: json<Record<string, string>>(rows[0].context, {}) }
}
async function registrationOptions(req: Request, purpose: string, context: object) {
  const credentials = await (await getDb()).query('SELECT id, transports FROM credentials')
  const options = await generateRegistrationOptions({ rpName: OWNER.vaultName, rpID: relyingParty(req).rpID,
    // userID stays fixed: every passkey belongs to the one owner
    userName: (OWNER.ownerName || 'owner').toLowerCase(), userDisplayName: OWNER.ownerName || 'Owner', userID: new TextEncoder().encode('owner'),
    attestationType: 'none', authenticatorSelection: { residentKey: 'required', userVerification: 'required' },
    excludeCredentials: credentials.map(c => ({ id: String(c.id), transports: c.transports as AuthenticatorTransport[] })),
  })
  return challengeResponse(req, options, purpose, context)
}
export async function enrollOptions(req: Request) {
  requireSignInOn()
  const input = deviceNameSchema.extend({ setupCode: z.string().trim().toUpperCase() }).parse(await req.json())
  const db = await getDb()
  const valid = await db.query('SELECT code_hash FROM setup_codes WHERE code_hash = $1 AND used_at IS NULL AND expires_at > now() AND NOT EXISTS (SELECT 1 FROM credentials)', [hash(input.setupCode)])
  if (!valid.length) throw new HttpError(400, 'Invalid or expired setup code')
  return registrationOptions(req, 'enroll', { codeHash: hash(input.setupCode), deviceName: input.deviceName })
}
async function signedInResponse(req: Request, id: string) {
  const { token } = await createSession(id, req.headers.get('user-agent') ?? '')
  return setCookie(setCookie(ok(), req, 'vault_session', token, 30 * 86400), req, 'vault_challenge', '', 0)
}
export async function registerVerify(req: Request, purpose: 'enroll' | 'request') {
  requireSignInOn()
  const { response } = z.object({ response: z.record(z.string(), z.unknown()) }).parse(await req.json())
  const { challenge, context } = await takeChallenge(req, purpose)
  if (purpose === 'request') {
    const device = await requestByCookie(req)
    if (!device || device.status !== 'approved' || device.id !== context.requestId) throw new HttpError(403, 'Device approval required')
  }
  const rp = relyingParty(req)
  let result
  try { result = await verifyRegistrationResponse({ response: response as unknown as RegistrationResponseJSON, expectedChallenge: challenge, expectedOrigin: rp.origin, expectedRPID: rp.rpID, requireUserVerification: true }) }
  catch { throw new HttpError(400, 'Passkey verification failed') }
  if (!result.verified || !result.registrationInfo) throw new HttpError(400, 'Passkey verification failed')
  const c = result.registrationInfo.credential
  // Consume the approval and insert the credential in one statement: parallel verifications cannot reuse it.
  const approval = purpose === 'enroll'
    ? `UPDATE setup_codes SET used_at = now() WHERE code_hash = $5 AND used_at IS NULL AND expires_at > now()
       AND NOT EXISTS (SELECT 1 FROM credentials) RETURNING code_hash`
    : `UPDATE device_requests SET status = 'used' WHERE id = $5 AND secret_hash = $6 AND status = 'approved' AND expires_at > now() RETURNING id`
  const values: unknown[] = [c.id, Buffer.from(c.publicKey).toString('base64url'), c.counter, c.transports ?? [], purpose === 'enroll' ? context.codeHash : context.requestId]
  if (purpose === 'request') values.push(hash(cookie(req, 'vault_request') ?? ''))
  values.push(context.deviceName)
  const rows = await (await getDb()).query(`WITH approval AS (${approval})
    INSERT INTO credentials (id, public_key, counter, transports, device_name, last_used_at)
    SELECT $1,$2,$3,$4::text[],$${values.length},now() FROM approval ON CONFLICT (id) DO NOTHING RETURNING id`, values)
  if (!rows.length) throw new HttpError(400, 'Approval expired or already used')
  const signedIn = await signedInResponse(req, c.id)
  return purpose === 'request' ? setCookie(signedIn, req, 'vault_request', '', 0) : signedIn
}
export async function loginOptions(req: Request) {
  requireSignInOn()
  const options = await generateAuthenticationOptions({ rpID: relyingParty(req).rpID, userVerification: 'required' })
  return challengeResponse(req, options, 'login', {})
}
export async function loginVerify(req: Request) {
  requireSignInOn()
  const { response } = z.object({ response: z.object({ id: z.string() }).passthrough() }).parse(await req.json())
  const { challenge } = await takeChallenge(req, 'login')
  const db = await getDb(), rows = await db.query('SELECT * FROM credentials WHERE id = $1', [response.id])
  if (!rows[0]) throw new HttpError(400, 'Unknown passkey')
  const c = rows[0], rp = relyingParty(req)
  let result
  try { result = await verifyAuthenticationResponse({ response: response as unknown as AuthenticationResponseJSON, expectedChallenge: challenge, expectedOrigin: rp.origin, expectedRPID: rp.rpID, requireUserVerification: true,
    credential: { id: String(c.id), publicKey: Buffer.from(String(c.public_key), 'base64url'), counter: Number(c.counter), transports: c.transports as AuthenticatorTransport[] } }) }
  catch { throw new HttpError(400, 'Passkey verification failed') }
  if (!result.verified) throw new HttpError(400, 'Passkey verification failed')
  const updated = await db.query('UPDATE credentials SET counter = $1, last_used_at = now() WHERE id = $2 AND counter = $3 RETURNING id', [result.authenticationInfo.newCounter, c.id, c.counter])
  if (!updated.length) throw new HttpError(400, 'Passkey changed; try again')
  return signedInResponse(req, String(c.id))
}
export async function authState(req: Request) {
  if (!signInEnabled()) return ok({ signInEnabled: false, enrolled: false, signedIn: true, deviceName: LOCAL_SESSION.deviceName })
  const session = await getSession(cookie(req, 'vault_session'))
  return ok({ signInEnabled: true, enrolled: (await (await getDb()).query('SELECT id FROM credentials LIMIT 1')).length > 0, signedIn: !!session, deviceName: session?.deviceName ?? null })
}
export async function logout(req: Request) {
  requireSignInOn()
  const token = cookie(req, 'vault_session')
  if (token) await (await getDb()).query('DELETE FROM sessions WHERE id_hash = $1', [hash(token)])
  return setCookie(ok(), req, 'vault_session', '', 0)
}
export async function createRequest(req: Request) {
  requireSignInOn()
  const { deviceName } = deviceNameSchema.parse(await req.json())
  const id = newId(), token = secret(), db = await getDb()
  for (let attempt = 0; attempt < 20; attempt++) {
    const version = await mutationVersion(), code = String(randomInt(0, 1_000_000)).padStart(6, '0')
    const rows = await db.query(`WITH guard AS (UPDATE helper_status SET version=version WHERE id=2 AND xmin::text=$5 RETURNING id),
      expired AS (DELETE FROM device_requests WHERE expires_at <= now() AND EXISTS (SELECT 1 FROM guard)),
      pending AS MATERIALIZED (SELECT code FROM device_requests WHERE status='pending' AND expires_at > now()),
      inserted AS (INSERT INTO device_requests (id,code,device_name,secret_hash,expires_at)
        SELECT $1,$2,$3,$4,now() + interval '10 minutes' WHERE EXISTS (SELECT 1 FROM guard)
        AND (SELECT count(*) FROM pending) < 5 AND NOT EXISTS (SELECT 1 FROM pending WHERE code=$2) RETURNING expires_at)
      SELECT EXISTS (SELECT 1 FROM guard) AS applied,(SELECT count(*) FROM pending) AS pending_count,
        (SELECT expires_at FROM inserted) AS expires_at`, [id, code, deviceName, hash(token), version])
    if (!rows[0].applied) continue
    if (Number(rows[0].pending_count) >= 5) throw new HttpError(429, 'Too many pending requests. Approve or wait 10 minutes.')
    if (!rows[0].expires_at) continue // A pending request already has this random code.
    return setCookie(ok({ id, code, expiresAt: iso(rows[0].expires_at) }), req, 'vault_request', token, 600)
  }
  throw new HttpError(409, 'Device requests changed; try again')
}
async function requestByCookie(req: Request) {
  const token = cookie(req, 'vault_request')
  if (!token) return null
  const db = await getDb()
  await db.query("UPDATE device_requests SET status = 'expired' WHERE secret_hash = $1 AND expires_at <= now() AND status IN ('pending','approved')", [hash(token)])
  return (await db.query('SELECT * FROM device_requests WHERE secret_hash = $1', [hash(token)]))[0] ?? null
}
export async function pollRequest(req: Request) {
  requireSignInOn()
  const r = await requestByCookie(req)
  if (!r) throw new HttpError(403, 'Device request cookie required')
  return ok({ status: r.status, code: r.code, deviceName: r.device_name })
}
export async function requestOptions(req: Request) {
  requireSignInOn()
  const r = await requestByCookie(req)
  if (!r || r.status !== 'approved') throw new HttpError(403, 'Device approval required')
  return registrationOptions(req, 'request', { requestId: r.id, deviceName: r.device_name })
}
export async function devices(req: Request) {
  requireSignInOn()
  const session = await requireApiSession(req)
  if (session instanceof Response) return session
  const db = await getDb()
  const [credentials, requests, keys] = await Promise.all([
    db.query('SELECT id, device_name, created_at, last_used_at FROM credentials ORDER BY created_at'),
    db.query("SELECT id, code, device_name, created_at, expires_at FROM device_requests WHERE status = 'pending' AND expires_at > now() ORDER BY created_at"),
    db.query('SELECT id, name, created_at, last_used_at, revoked_at FROM api_keys ORDER BY created_at'),
  ])
  return ok({ currentCredentialId: session.credentialId,
    credentials: credentials.map(c => ({ id: c.id, deviceName: c.device_name, createdAt: iso(c.created_at), lastUsedAt: isoOrNull(c.last_used_at) })),
    requests: requests.map(r => ({ id: r.id, code: r.code, deviceName: r.device_name, createdAt: iso(r.created_at), expiresAt: iso(r.expires_at) })),
    keys: keys.map(k => ({ id: k.id, name: k.name, createdAt: iso(k.created_at), lastUsedAt: isoOrNull(k.last_used_at), revokedAt: isoOrNull(k.revoked_at) })),
  })
}
export async function decideRequest(req: Request, id: string, status: 'approved' | 'denied') {
  requireSignInOn()
  const session = await requireApiSession(req)
  if (session instanceof Response) return session
  const rows = await (await getDb()).query("UPDATE device_requests SET status = $1, approved_by = $2 WHERE id = $3 AND status = 'pending' AND expires_at > now() RETURNING id", [status, session.credentialId, id])
  if (!rows.length) throw new HttpError(404, 'Pending request not found')
  return ok()
}
export async function renameCredential(req: Request, id: string) {
  requireSignInOn()
  const session = await requireApiSession(req)
  if (session instanceof Response) return session
  const { deviceName } = deviceNameSchema.parse(await req.json())
  const rows = await (await getDb()).query('UPDATE credentials SET device_name = $1 WHERE id = $2 RETURNING id', [deviceName, id])
  if (!rows.length) throw new HttpError(404, 'Device not found')
  return ok()
}
export async function removeCredential(req: Request, id: string) {
  requireSignInOn()
  const session = await requireApiSession(req)
  if (session instanceof Response) return session
  const db = await getDb()
  // Lock all credentials before counting so simultaneous removals cannot delete the last two.
  const rows = await db.query(`WITH locked AS MATERIALIZED (SELECT id FROM credentials ORDER BY id FOR UPDATE),
    removed AS (DELETE FROM credentials WHERE id = $1 AND (SELECT count(*) FROM locked) > 1 RETURNING id),
    sessions_removed AS (DELETE FROM sessions WHERE credential_id IN (SELECT id FROM removed))
    SELECT id FROM removed`, [id])
  if (!rows.length) {
    if (!(await db.query('SELECT id FROM credentials WHERE id = $1', [id])).length) throw new HttpError(404, 'Device not found')
    throw new HttpError(409, 'Keep at least one approved device')
  }
  return ok()
}
export async function newKey(req: Request) {
  requireSignInOn()
  const session = await requireApiSession(req)
  if (session instanceof Response) return session
  const { name } = z.object({ name: z.string().trim().min(1).max(100) }).parse(await req.json())
  return ok(await createApiKey(name))
}
export async function revokeKey(req: Request, id: string) {
  requireSignInOn()
  const session = await requireApiSession(req)
  if (session instanceof Response) return session
  const rows = await (await getDb()).query('UPDATE api_keys SET revoked_at = coalesce(revoked_at, now()) WHERE id = $1 RETURNING id', [id])
  if (!rows.length) throw new HttpError(404, 'Key not found')
  return ok()
}

