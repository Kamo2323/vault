'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Check, Copy, KeyRound, Laptop, LogOut, Pencil, Smartphone, Trash2, X } from 'lucide-react'
import { api, copyText } from '@/lib/client/api'
import { OWNER } from '@/lib/shared/owner-client'
import { signOut } from '@/lib/client/passkeys'
import { MS } from '@/components/motion/tokens'
import { Button, Dot, Field, Kbd, Tag } from '@/components/ui'

interface Credential {
  id: string
  deviceName: string
  createdAt: string
  lastUsedAt: string | null
}
interface DeviceRequest {
  id: string
  code: string
  deviceName: string
  createdAt: string
  expiresAt: string
}
interface ApiKey {
  id: string
  name: string
  createdAt: string
  lastUsedAt: string | null
  revokedAt: string | null
}
interface DevicesSnapshot {
  currentCredentialId: string
  credentials: Credential[]
  requests: DeviceRequest[]
  keys: ApiKey[]
}

const when = (iso: string | null) => {
  if (!iso) return 'never'
  const d = new Date(iso)
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
}

function DeviceIcon({ name }: { name: string }) {
  return /iphone|ipad|android|phone/i.test(name) ? <Smartphone aria-hidden /> : <Laptop aria-hidden />
}

// The classes drow, drow--request, keymaker, keyshow and keyshow__key carry no
// styles: they are kept beside the dv- names for tests/e2e/smoke.ts and screens.ts.

export function DevicesManager() {
  const router = useRouter()
  const [data, setData] = useState<DevicesSnapshot | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [signingOut, setSigningOut] = useState(false)
  const [signOutError, setSignOutError] = useState<string | null>(null)

  const load = useCallback(async () => {
    try {
      setData(await api<DevicesSnapshot>('/api/devices'))
      setError(null)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load devices.')
    }
  }, [])

  // Pending requests arrive while he watches: poll every 5 s while visible
  useEffect(() => {
    load()
    const t = setInterval(() => {
      if (!document.hidden) load()
    }, 5000)
    return () => clearInterval(t)
  }, [load])

  const act = async (fn: () => Promise<unknown>) => {
    try {
      await fn()
      await load()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'That did not work.')
    }
  }

  // Leave only once the server has ended the session; otherwise say so and let him retry
  const leave = async () => {
    setSigningOut(true)
    setSignOutError(null)
    try {
      await signOut()
      router.push('/login')
      router.refresh()
    } catch (e) {
      setSignOutError(`Could not sign out: ${e instanceof Error ? e.message : 'the vault did not answer'}. You are still signed in on this device.`)
      setSigningOut(false)
    }
  }

  if (!data) return <p className={error ? 'dv-note dv-error' : 'dv-note'}>{error ?? 'Loading…'}</p>
  const activeKeys = data.keys.filter((k) => !k.revokedAt)

  return (
    <div className="dv">
      {error && <p className="dv-error">{error}</p>}

      {data.requests.length > 0 && (
        <section className="dv-sec">
          <h2 className="dv-sec__title">
            <Dot tone="lit" />
            Waiting for approval
          </h2>
          <div className="dv-list">
            {data.requests.map((r) => (
              <div key={r.id} className="dv-row dv-row--request drow drow--request">
                <span className="dv-row__icon">
                  <DeviceIcon name={r.deviceName} />
                </span>
                <div className="dv-row__text">
                  <span className="dv-row__name">{r.deviceName}</span>
                  <span className="dv-row__meta">
                    Check the code on that device: <b className="dv-code">{r.code}</b>
                  </span>
                </div>
                <div className="dv-row__actions">
                  <Button variant="ghost" icon={X} onClick={() => act(() => api(`/api/devices/requests/${r.id}/deny`, { method: 'POST', json: {} }))}>
                    Deny
                  </Button>
                  <Button icon={Check} onClick={() => act(() => api(`/api/devices/requests/${r.id}/approve`, { method: 'POST', json: {} }))}>
                    Approve
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      <section className="dv-sec">
        <h2 className="dv-sec__title">
          Approved devices
          <span className="dv-sec__count">{data.credentials.length}</span>
        </h2>
        <p className="dv-sec__sub">Each one signs in with its own passkey: Windows Hello, Face ID or Touch ID. To add a device, open the vault on it and choose “Request access”.</p>
        <div className="dv-list">
          {data.credentials.map((c) => (
            <CredentialRow
              key={c.id}
              c={c}
              current={c.id === data.currentCredentialId}
              last={data.credentials.length === 1}
              onRename={(name) => act(() => api(`/api/devices/credentials/${c.id}`, { method: 'PATCH', json: { deviceName: name } }))}
              onRemove={() => act(() => api(`/api/devices/credentials/${c.id}`, { method: 'DELETE' }))}
            />
          ))}
        </div>
        <div className="dv-sec__foot">
          <Button variant="ghost" icon={LogOut} disabled={signingOut} onClick={leave}>
            {signingOut ? 'Signing out…' : signOutError ? 'Try signing out again' : 'Sign out of this device'}
          </Button>
          {signOutError && (
            <p className="dv-error" role="alert">
              {signOutError}
            </p>
          )}
        </div>
      </section>

      <section className="dv-sec">
        <h2 className="dv-sec__title">iPhone share key</h2>
        <p className="dv-sec__sub">
          Lets the “Save to Vault” Shortcut send links from the share sheet. It can only add links, nothing else.
        </p>
        <KeyMaker onMade={load} />
        {activeKeys.length > 0 && (
          <div className="dv-list">
            {activeKeys.map((k) => (
              <div key={k.id} className="dv-row drow">
                <span className="dv-row__icon">
                  <KeyRound aria-hidden />
                </span>
                <div className="dv-row__text">
                  <span className="dv-row__name">{k.name}</span>
                  <span className="dv-row__meta">
                    Made {when(k.createdAt)} · last used {when(k.lastUsedAt)}
                  </span>
                </div>
                <div className="dv-row__actions">
                  <RevokeButton onConfirm={() => act(() => api(`/api/keys/${k.id}`, { method: 'DELETE' }))} />
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  )
}

function CredentialRow({
  c,
  current,
  last,
  onRename,
  onRemove,
}: {
  c: Credential
  current: boolean
  last: boolean
  onRename: (name: string) => Promise<void>
  onRemove: () => Promise<void>
}) {
  const [editing, setEditing] = useState(false)
  const [name, setName] = useState(c.deviceName)
  const [confirm, setConfirm] = useState(false)
  return (
    <div className="dv-row drow">
      <span className="dv-row__icon">
        <DeviceIcon name={c.deviceName} />
      </span>
      <div className="dv-row__text">
        {editing ? (
          <form
            className="dv-row__edit"
            onSubmit={async (e) => {
              e.preventDefault()
              if (name.trim()) await onRename(name.trim())
              setEditing(false)
            }}
          >
            <Field value={name} autoFocus maxLength={100} onChange={(e) => setName(e.target.value)} aria-label="Device name" trailing={<Kbd>Enter</Kbd>} />
          </form>
        ) : (
          <span className="dv-row__name">
            {c.deviceName}
            {current && <Tag>This device</Tag>}
          </span>
        )}
        <span className="dv-row__meta">
          Added {when(c.createdAt)} · last used {when(c.lastUsedAt)}
        </span>
      </div>
      <div className="dv-row__actions">
        {confirm ? (
          <>
            <Button variant="danger" icon={null} onClick={() => onRemove().then(() => setConfirm(false))}>
              Remove
            </Button>
            <Button variant="ghost" icon={null} onClick={() => setConfirm(false)}>
              Keep
            </Button>
          </>
        ) : (
          <>
            <Button variant="icon" icon={Pencil} on={editing} aria-pressed={editing} onClick={() => setEditing((v) => !v)} aria-label="Rename" title="Rename" />
            {!last && <Button variant="icon" icon={Trash2} onClick={() => setConfirm(true)} aria-label="Remove" title="Remove" />}
          </>
        )}
      </div>
    </div>
  )
}

function RevokeButton({ onConfirm }: { onConfirm: () => Promise<void> }) {
  const [ask, setAsk] = useState(false)
  return ask ? (
    <>
      <Button variant="danger" icon={null} onClick={onConfirm}>
        Revoke
      </Button>
      <Button variant="ghost" icon={null} onClick={() => setAsk(false)}>
        Keep
      </Button>
    </>
  ) : (
    <Button variant="ghost" icon={null} onClick={() => setAsk(true)}>
      Revoke
    </Button>
  )
}

function KeyMaker({ onMade }: { onMade: () => Promise<void> }) {
  const [made, setMade] = useState<{ name: string; key: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const [name, setName] = useState(OWNER.ownerName ? `${OWNER.ownerName}'s iPhone` : 'iPhone')
  const [error, setError] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current)
    },
    [],
  )

  if (made)
    return (
      <div className="dv-made keyshow">
        <p className="dv-made__note">Copy it into the Shortcut now. It won&apos;t be shown again.</p>
        <code className="dv-made__key keyshow__key">{made.key}</code>
        <div className="dv-made__actions">
          <Button
            icon={Copy}
            swapIcon={Check}
            swapped={copied}
            onClick={async () => {
              if (!(await copyText(made.key))) return
              setCopied(true)
              if (timer.current) clearTimeout(timer.current)
              timer.current = setTimeout(() => setCopied(false), MS.copied)
            }}
          >
            <span aria-live="polite">{copied ? 'Copied' : 'Copy key'}</span>
          </Button>
          <Button variant="ghost" icon={null} onClick={() => (setCopied(false), setMade(null))}>
            Done
          </Button>
        </div>
      </div>
    )
  return (
    <form
      className="dv-key keymaker"
      onSubmit={async (e) => {
        e.preventDefault()
        setBusy(true)
        try {
          const res = await api<{ id: string; name: string; key: string }>('/api/keys', { method: 'POST', json: { name: name.trim() || 'iPhone' } })
          setMade(res)
          setError(null)
          await onMade()
        } catch (e) {
          setError(e instanceof Error ? e.message : 'Could not make a key.')
        } finally {
          setBusy(false)
        }
      }}
    >
      <Field value={name} maxLength={100} onChange={(e) => setName(e.target.value)} aria-label="Key name" />
      <Button type="submit" variant="ghost" icon={KeyRound} disabled={busy}>
        Create key
      </Button>
      {error && <p className="dv-error">{error}</p>}
    </form>
  )
}
