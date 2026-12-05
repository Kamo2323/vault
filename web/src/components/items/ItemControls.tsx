'use client'

import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Trash2 } from 'lucide-react'
import { api } from '@/lib/client/api'
import { copyText } from '@/lib/client/api'
import { Button, Field } from '@/components/ui'
import { MS } from '@/components/motion/tokens'
import { hexColors } from './safe'

/** His note on an item: edit in place, saved with PATCH /api/items/:id. */
export function NoteEditor({ id, initial }: { id: string; initial: string }) {
  const router = useRouter()
  const [note, setNote] = useState(initial)
  const [saved, setSaved] = useState(initial)
  const [state, setState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle')
  const dirty = note.trim() !== saved.trim()
  const save = async () => {
    setState('saving')
    try {
      await api(`/api/items/${id}`, { method: 'PATCH', json: { note: note.trim() } })
      setSaved(note.trim())
      setState('saved')
      router.refresh()
    } catch {
      setState('error')
    }
  }
  return (
    <form
      className="ip-sec note-editor"
      onSubmit={(e) => {
        e.preventDefault()
        if (dirty) save()
      }}
    >
      <div className="note-editor__head">
        <label className="ip-sec__title" htmlFor={`note-${id}`}>
          Your note
        </label>
        <span className="note-editor__status" aria-live="polite">
          {state === 'saving' ? 'Saving…' : state === 'saved' ? 'Saved' : ''}
        </span>
        {dirty && (
          <Button type="submit" variant="ghost" icon={null} className="note-editor__save" disabled={state === 'saving'}>
            Save note
          </Button>
        )}
      </div>
      <Field
        multiline
        id={`note-${id}`}
        aria-label="Your note"
        value={note}
        maxLength={2000}
        placeholder="Why you kept it, what to try…"
        onChange={(e) => {
          setNote(e.target.value)
          setState('idle')
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && (e.metaKey || e.ctrlKey) && dirty) save()
        }}
      />
      {state === 'error' && (
        <p className="ip-error" role="alert">
          Could not save. Try again.
        </p>
      )}
    </form>
  )
}

/** Removes a saved item, after a second press. */
export function DeleteItem({ id, back }: { id: string; back: string }) {
  const router = useRouter()
  const [ask, setAsk] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const remove = useRef<HTMLButtonElement | HTMLAnchorElement>(null)
  const keep = useRef<HTMLButtonElement | HTMLAnchorElement>(null)
  // The pressed button leaves the page each time: hand the keyboard to the one that took its place
  const asked = useRef(false)
  useEffect(() => {
    if (ask) keep.current?.focus()
    else if (asked.current) remove.current?.focus()
    asked.current = ask
  }, [ask])
  if (!ask)
    return (
      <Button ref={remove} variant="quiet" tone="danger" icon={Trash2} iconSide="start" className="ip-remove" onClick={() => setAsk(true)}>
        Remove
      </Button>
    )
  return (
    <span className="confirm">
      Remove it from the vault?
      <Button
        variant="danger"
        icon={Trash2}
        busy={busy}
        onClick={async () => {
          setBusy(true)
          try {
            await api(`/api/items/${id}`, { method: 'DELETE' })
            router.push(back)
            router.refresh()
          } catch (e) {
            setError(e instanceof Error ? e.message : 'Could not remove it.')
            setBusy(false)
          }
        }}
      >
        Yes, remove
      </Button>
      <Button ref={keep} variant="ghost" icon={null} onClick={() => setAsk(false)}>
        Keep it
      </Button>
      {error && (
        <span className="ip-error" role="alert">
          {error}
        </span>
      )}
    </span>
  )
}

/** A palette swatch that copies its hex. */
export function Swatch({ color }: { color: string }) {
  const [copied, setCopied] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current)
    },
    [],
  )
  if (!hexColors([color]).length) return null
  return (
    <button
      type="button"
      className="ip-swatch"
      title={`Copy ${color}`}
      onClick={async () => {
        if (await copyText(color)) {
          setCopied(true)
          if (timer.current) clearTimeout(timer.current)
          timer.current = setTimeout(() => setCopied(false), MS.copied)
        }
      }}
    >
      <i style={{ backgroundColor: color }} />
      <span aria-live="polite">{copied ? 'Copied' : color.toUpperCase()}</span>
    </button>
  )
}
