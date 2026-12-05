'use client'

import { useCallback, useEffect, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { ArrowLeft, ArrowRight } from 'lucide-react'
import { Button, Dot, Field } from '@/components/ui'
import { ApiError } from '@/lib/client/api'
import { safeNext } from '@/lib/client/safe-next'
import { authState, guessDeviceName, registerApproved, requestAccess, requestStatus, signIn, type RequestStatus } from '@/lib/client/passkeys'
import { AuthCard } from './AuthStage'
import { OWNER } from '@/lib/shared/owner-client'

type View =
  | { name: 'loading' }
  | { name: 'setup' }
  | { name: 'signin' }
  | { name: 'request' }
  | { name: 'code'; code: string; deviceName: string; status: RequestStatus; expiresAt: number | null }

const POLL_MS = 2000

/**
 * The sign-in card: the wordmark, one line and one solid button. It sits in an
 * <AuthStage> (the painting), which the page provides. Every step of the way in
 * lives here: checking, first set-up, sign in, request access, and the code
 * that another device approves.
 */
export function LoginView() {
  const router = useRouter()
  const params = useSearchParams()
  const rawNext = params.get('next')
  const [view, setView] = useState<View>({ name: 'loading' })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [deviceName, setDeviceName] = useState('')
  // A problem checking on the request: `fatal` ends the wait, otherwise we keep trying
  const [pollIssue, setPollIssue] = useState<{ fatal: boolean; text: string } | null>(null)

  const done = useCallback(() => {
    router.replace(safeNext(rawNext, window.location.origin))
    router.refresh()
  }, [router, rawNext])

  useEffect(() => {
    setDeviceName(guessDeviceName())
    authState()
      .then(async (s) => {
        if (s.signedIn) return done()
        if (!s.enrolled) return setView({ name: 'setup' })
        // A request started earlier on this device (its cookie lasts 10 minutes)
        try {
          const r = await requestStatus()
          if (r.status === 'pending' || r.status === 'approved') return setView({ name: 'code', code: r.code, deviceName: r.deviceName, status: r.status, expiresAt: null })
        } catch {
          // no request in progress
        }
        setView({ name: 'signin' })
      })
      .catch(() => setView({ name: 'signin' }))
  }, [done])

  // While a request is pending, ask every 2 s whether it was approved. One
  // request at a time (the next is scheduled when the last one answers), and the
  // code's own expiry ends the wait even if the server never says so.
  const waiting = view.name === 'code' && view.status === 'pending'
  const expiresAt = view.name === 'code' ? view.expiresAt : null
  useEffect(() => {
    if (!waiting) return
    let disposed = false
    let timer: ReturnType<typeof setTimeout> | null = null
    const finish = (status: RequestStatus) => setView((v) => (v.name === 'code' ? { ...v, status } : v))
    const check = async () => {
      if (disposed) return
      if (expiresAt && Date.now() >= expiresAt) return finish('expired')
      try {
        const r = await requestStatus()
        if (disposed) return
        setPollIssue(null)
        if (r.status !== 'pending') return finish(r.status)
      } catch (e) {
        if (disposed) return
        if (e instanceof ApiError && e.status === 403) {
          // The request cookie is gone (it lasts 10 minutes): nothing left to wait for
          setPollIssue({ fatal: true, text: 'This request is no longer open on this device. Request access again.' })
          return
        }
        setPollIssue({ fatal: false, text: e instanceof ApiError ? e.message : 'Can’t reach the vault right now. Still trying…' })
      }
      if (!disposed) timer = setTimeout(check, POLL_MS)
    }
    timer = setTimeout(check, POLL_MS)
    return () => {
      disposed = true
      if (timer) clearTimeout(timer)
    }
  }, [waiting, expiresAt])

  const run = async (fn: () => Promise<void>) => {
    // A working button stays lit instead of greying out, so the guard against a second go is here
    if (busy) return
    setBusy(true)
    setError(null)
    try {
      await fn()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong.')
    } finally {
      setBusy(false)
    }
  }

  const problem = error && (
    <p className="auth__error" role="alert">
      {error}
    </p>
  )

  return (
    <AuthCard title={OWNER.vaultName}>
      {view.name === 'loading' && <p className="auth__sub">Checking this device…</p>}

      {view.name === 'setup' && (
        <>
          <p className="auth__sub">This vault has no devices yet. Set it up with a one-time code from the helper on your computer.</p>
          <Button href="/enroll" block className="auth__go" icon={ArrowRight}>
            Set up this vault
          </Button>
        </>
      )}

      {view.name === 'signin' && (
        <>
          <p className="auth__sub">Private. Only devices you have approved can open it.</p>
          <div className="auth__form">
            <Button block className="auth__go" busy={busy} onClick={() => run(async () => (await signIn(), done()))}>
              {busy ? 'Waiting for your passkey…' : 'Sign in with passkey'}
            </Button>
            <p className="auth__hint">Windows Hello, Face ID or Touch ID</p>
            {problem}
          </div>
          <div className="auth__alt">
            New device?
            <Button variant="quiet" onClick={() => (setError(null), setView({ name: 'request' }))}>
              Request access
            </Button>
          </div>
        </>
      )}

      {view.name === 'request' && (
        <>
          <p className="auth__sub">Name this device, then approve it from one that is already signed in.</p>
          <form
            className="auth__form"
            onSubmit={(e) => {
              e.preventDefault()
              run(async () => {
                const r = await requestAccess(deviceName.trim() || guessDeviceName())
                setPollIssue(null)
                setView({
                  name: 'code',
                  code: r.code,
                  deviceName: deviceName.trim() || guessDeviceName(),
                  status: 'pending',
                  expiresAt: Number.isFinite(Date.parse(r.expiresAt)) ? Date.parse(r.expiresAt) : null,
                })
              })
            }}
          >
            <Field label="Device name" name="device-name" value={deviceName} maxLength={100} onChange={(e) => setDeviceName(e.target.value)} placeholder="iPhone" />
            <Button type="submit" block className="auth__go" busy={busy}>
              Request access
            </Button>
            {problem}
          </form>
          <div className="auth__alt">
            <Button variant="quiet" icon={ArrowLeft} iconSide="start" onClick={() => setView({ name: 'signin' })}>
              Back to sign in
            </Button>
          </div>
        </>
      )}

      {view.name === 'code' && (
        <>
          <p className="auth__sub">
            {view.status === 'approved' ? (
              <>
                <b>{view.deviceName}</b> is approved. Create its passkey to finish.
              </>
            ) : (
              <>
                Approve it on a device that&apos;s already signed in: open <b>Devices</b> there and check that the code matches.
              </>
            )}
          </p>
          <div className="code-big" role="img" aria-label={`Code ${view.code.split('').join(' ')}`}>
            {view.code.split('').map((d, i) => (
              <span key={i}>{d}</span>
            ))}
          </div>
          {view.status === 'pending' && !pollIssue?.fatal && (
            <div className="auth__wait" role="status">
              <Dot tone="lit" pulse />
              <span>
                Waiting for approval.{' '}
                {view.expiresAt ? `This code runs out at ${new Date(view.expiresAt).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}.` : 'This code lasts 10 minutes.'}
              </span>
            </div>
          )}
          {view.status === 'pending' && pollIssue && (
            <>
              <p className="auth__error" role="alert">
                {pollIssue.text}
              </p>
              {pollIssue.fatal && (
                <Button variant="ghost" block className="auth__go" icon={ArrowRight} onClick={() => (setPollIssue(null), setView({ name: 'request' }))}>
                  Request again
                </Button>
              )}
            </>
          )}
          {view.status === 'approved' && (
            <Button block className="auth__go" busy={busy} onClick={() => run(async () => (await registerApproved(), done()))}>
              {busy ? 'Waiting for your passkey…' : 'Create passkey'}
            </Button>
          )}
          {(view.status === 'denied' || view.status === 'expired' || view.status === 'used') && (
            <>
              <p className="auth__error" role="alert">
                {view.status === 'denied'
                  ? 'That request was denied.'
                  : view.status === 'expired'
                    ? 'That code expired. Request access again.'
                    : 'That request was already used.'}
              </p>
              <Button variant="ghost" block className="auth__go" icon={ArrowRight} onClick={() => (setPollIssue(null), setView({ name: 'request' }))}>
                {view.status === 'expired' ? 'Request again' : 'Try again'}
              </Button>
            </>
          )}
          {problem}
          <div className="auth__alt">
            <Button variant="quiet" onClick={() => setView({ name: 'signin' })}>
              This device already has a passkey
            </Button>
          </div>
        </>
      )}
    </AuthCard>
  )
}
