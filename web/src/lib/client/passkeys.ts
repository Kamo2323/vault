// Passkey flows against the vault's auth routes (see the HTTP API contract).
// Each returns normally on success; throws an Error with a plain message
// otherwise.

import { startAuthentication, startRegistration, WebAuthnError } from '@simplewebauthn/browser'
import type { PublicKeyCredentialCreationOptionsJSON, PublicKeyCredentialRequestOptionsJSON } from '@simplewebauthn/browser'
import { api, ApiError } from './api'

export interface AuthState {
  enrolled: boolean
  signedIn: boolean
  deviceName: string | null
}

export type RequestStatus = 'pending' | 'approved' | 'denied' | 'expired' | 'used'

export function authState() {
  return api<AuthState>('/api/auth/state')
}

/** Turns WebAuthn's errors into words. A cancelled prompt is not an error worth shouting about. */
function friendly(e: unknown): Error {
  if (e instanceof WebAuthnError) {
    if (e.code === 'ERROR_CEREMONY_ABORTED') return new Error('Cancelled.')
    if (e.code === 'ERROR_AUTHENTICATOR_PREVIOUSLY_REGISTERED') return new Error('This device already has a passkey for the vault. Sign in instead.')
  }
  if (e instanceof Error) {
    if (e.name === 'NotAllowedError') return new Error('The passkey prompt was closed or timed out. Try again.')
    return e
  }
  return new Error('Something went wrong.')
}

async function register(optionsPath: string, verifyPath: string, body?: unknown) {
  const optionsJSON = await api<PublicKeyCredentialCreationOptionsJSON>(optionsPath, { method: 'POST', json: body ?? {} })
  let response
  try {
    response = await startRegistration({ optionsJSON })
  } catch (e) {
    throw friendly(e)
  }
  await api<{ ok: true }>(verifyPath, { method: 'POST', json: { response } })
}

export async function signIn() {
  const optionsJSON = await api<PublicKeyCredentialRequestOptionsJSON>('/api/auth/login/options', { method: 'POST', json: {} })
  let response
  try {
    response = await startAuthentication({ optionsJSON })
  } catch (e) {
    throw friendly(e)
  }
  await api<{ ok: true }>('/api/auth/login/verify', { method: 'POST', json: { response } })
}

export function enroll(setupCode: string, deviceName: string) {
  return register('/api/auth/enroll/options', '/api/auth/enroll/verify', { setupCode, deviceName })
}

export function requestAccess(deviceName: string) {
  return api<{ id: string; code: string; expiresAt: string }>('/api/auth/request', { method: 'POST', json: { deviceName } })
}

export function requestStatus() {
  return api<{ status: RequestStatus; code: string; deviceName: string }>('/api/auth/request')
}

export function registerApproved() {
  return register('/api/auth/request/register/options', '/api/auth/request/register/verify')
}

/** Ends this device's session. Throws if the server could not (a 401 means there was no session left, which counts as done). */
export async function signOut() {
  try {
    await api<{ ok: true }>('/api/auth/logout', { method: 'POST', json: {} })
  } catch (e) {
    if (e instanceof ApiError && e.status === 401) return
    throw e
  }
}

/** A sensible default name for this device, e.g. "iPhone" or "Windows PC (Chrome)". */
export function guessDeviceName(): string {
  if (typeof navigator === 'undefined') return 'This device'
  const ua = navigator.userAgent
  const browser = /Edg\//.test(ua) ? 'Edge' : /Firefox\//.test(ua) ? 'Firefox' : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : ''
  let device = 'This device'
  if (/iPhone/.test(ua)) device = 'iPhone'
  else if (/iPad/.test(ua)) device = 'iPad'
  else if (/Android/.test(ua)) device = 'Android phone'
  else if (/Macintosh|Mac OS X/.test(ua)) device = 'MacBook'
  else if (/Windows/.test(ua)) device = 'Windows PC'
  else if (/Linux/.test(ua)) device = 'Linux PC'
  const mobile = device === 'iPhone' || device === 'iPad'
  return browser && !mobile ? `${device} (${browser})` : device
}
