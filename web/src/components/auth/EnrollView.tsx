'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { ArrowRight } from 'lucide-react'
import { Button, Field } from '@/components/ui'
import { enroll, guessDeviceName } from '@/lib/client/passkeys'
import { AuthCard } from './AuthStage'
import { OWNER } from '@/lib/shared/owner-client'

/** "ab12cd34" -> "AB12-CD34" as he types. */
function formatCode(raw: string) {
  const clean = raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8)
  return clean.length > 4 ? `${clean.slice(0, 4)}-${clean.slice(4)}` : clean
}

/** First set-up: a one-time code from the helper gives this device the vault's first passkey. */
export function EnrollView() {
  const router = useRouter()
  const [code, setCode] = useState('')
  const [deviceName, setDeviceName] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => setDeviceName(guessDeviceName()), [])

  return (
    <AuthCard title="Set up" dim={`${OWNER.vaultName}.`}>
      <p className="auth__sub">
        On your computer, run <code>npm run setup-code</code> in the <code>helper</code> folder. It prints a code that works once, for 10 minutes. This device then gets
        the vault&apos;s first passkey.
      </p>
      <form
        className="auth__form"
        onSubmit={async (e) => {
          e.preventDefault()
          // A working button stays lit instead of greying out, so the guard against a second go is here
          if (busy) return
          setBusy(true)
          setError(null)
          try {
            await enroll(code, deviceName.trim() || guessDeviceName())
            router.replace('/')
            router.refresh()
          } catch (err) {
            setError(err instanceof Error ? err.message : 'Something went wrong.')
          } finally {
            setBusy(false)
          }
        }}
      >
        <Field
          label="Setup code"
          className="auth__code"
          value={code}
          onChange={(e) => setCode(formatCode(e.target.value))}
          placeholder="XXXX-XXXX"
          autoComplete="one-time-code"
          autoCapitalize="characters"
          spellCheck={false}
          inputMode="text"
          required
          name="setup-code"
        />
        <Field label="Device name" value={deviceName} onChange={(e) => setDeviceName(e.target.value)} maxLength={100} name="device-name" />
        <Button type="submit" block className="auth__go" busy={busy} disabled={code.length !== 9}>
          {busy ? 'Waiting for your passkey…' : 'Create passkey'}
        </Button>
        {error && (
          <p className="auth__error" role="alert">
            {error}
          </p>
        )}
      </form>
      <div className="auth__alt">
        Already set up?
        <Button variant="quiet" href="/login" icon={ArrowRight}>
          Sign in
        </Button>
      </div>
    </AuthCard>
  )
}
