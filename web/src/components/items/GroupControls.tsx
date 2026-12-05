'use client'

import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Undo2, X } from 'lucide-react'
import { api } from '@/lib/client/api'
import { Button } from '@/components/ui'

/**
 * Takes one image out of its set. The image stays in the vault and returns to
 * the wall. If that leaves fewer than two, the set is gone: the item page then
 * goes back to Images, and the viewer (`stay`) carries on where it is.
 */
export function RemoveFromGroup({ groupId, imageId, title, stay = false }: { groupId: string; imageId: string; title: string; stay?: boolean }) {
  const router = useRouter()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  return (
    <span className="set-remove">
      <Button
        variant="quiet"
        icon={X}
        iconSide="start"
        busy={busy}
        aria-label={`Remove ${title} from the set`}
        onClick={async () => {
          setBusy(true)
          setError(null)
          try {
            const res = await api<{ dissolved: boolean }>(`/api/groups/${groupId}`, { method: 'PATCH', json: { remove: [imageId] } })
            if (res.dissolved && !stay) router.push('/saved/images')
            router.refresh()
            if (stay) setBusy(false)
          } catch (e) {
            setError(e instanceof Error ? e.message : 'Could not remove it from the set.')
            setBusy(false)
          }
        }}
      >
        Remove from set
      </Button>
      {error && (
        <span className="set-error" role="alert">
          {error}
        </span>
      )}
    </span>
  )
}

/** Undoes the set: every image stays, the set goes. Needs a second press. */
export function UndoGroup({ groupId }: { groupId: string }) {
  const router = useRouter()
  const [ask, setAsk] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const undo = useRef<HTMLButtonElement | HTMLAnchorElement>(null)
  const keep = useRef<HTMLButtonElement | HTMLAnchorElement>(null)
  // The pressed button leaves the page each time: hand the keyboard to the one that took its place
  const asked = useRef(false)
  useEffect(() => {
    if (ask) keep.current?.focus()
    else if (asked.current) undo.current?.focus()
    asked.current = ask
  }, [ask])

  if (!ask)
    return (
      <Button ref={undo} variant="quiet" icon={Undo2} iconSide="start" className="set-undo" onClick={() => setAsk(true)}>
        Undo set
      </Button>
    )
  return (
    <span className="set-confirm">
      Split it back into single images?
      <Button
        variant="ghost"
        icon={Undo2}
        busy={busy}
        onClick={async () => {
          setBusy(true)
          try {
            await api(`/api/groups/${groupId}`, { method: 'DELETE' })
            router.push('/saved/images')
            router.refresh()
          } catch (e) {
            setError(e instanceof Error ? e.message : 'Could not undo the set.')
            setBusy(false)
          }
        }}
      >
        Yes, undo it
      </Button>
      <Button ref={keep} variant="ghost" icon={null} onClick={() => setAsk(false)}>
        Keep it
      </Button>
      {error && (
        <span className="set-error" role="alert">
          {error}
        </span>
      )}
    </span>
  )
}
