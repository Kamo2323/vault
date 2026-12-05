'use client'

import { useId, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Plus } from 'lucide-react'
import { api } from '@/lib/client/api'
import { normalizeLabels } from '@/lib/shared/labels'
import { Button, Field, Tag } from '@/components/ui'

/**
 * His own labels on an item ("Web design", "UI"): tags with a remove button and a box that
 * suggests labels he already uses. Changes show at once and roll back if the save fails.
 */
export function LabelEditor({ id, initial, suggestions = [] }: { id: string; initial: string[]; suggestions?: string[] }) {
  const router = useRouter()
  const listId = useId()
  const [labels, setLabels] = useState(initial)
  const [draft, setDraft] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const save = async (next: string[]) => {
    const before = labels
    setLabels(next)
    setError(null)
    setBusy(true)
    try {
      const res = await api<{ item: { labels: string[] } }>(`/api/items/${id}`, { method: 'PATCH', json: { labels: next } })
      setLabels(res.item.labels)
      router.refresh()
    } catch {
      setLabels(before)
      setError('Could not save that label. Try again.')
    } finally {
      setBusy(false)
    }
  }
  const add = (raw: string) => {
    const next = normalizeLabels([...labels, raw])
    setDraft('')
    if (next.length === labels.length) {
      if (raw.trim().length > 40) setError('Labels can be up to 40 characters.')
      else if (labels.length >= 12) setError('An item can have up to 12 labels.')
      return
    }
    void save(next)
  }
  const offered = [...new Set(suggestions)].filter((s) => !labels.some((l) => l.toLowerCase() === s.toLowerCase()))
  return (
    <section className="ip-sec ledit" aria-label="Labels" aria-busy={busy || undefined}>
      <h2 className="ip-sec__title">Labels</h2>
      {labels.length > 0 && (
        <div className="ledit__tags">
          {labels.map((l) => (
            <Tag
              key={l}
              removeLabel={`Remove the label ${l}`}
              onRemove={() => {
                // One save at a time, as before
                if (!busy) void save(labels.filter((x) => x !== l))
              }}
            >
              {l}
            </Tag>
          ))}
        </div>
      )}
      <form
        className="ledit__add"
        onSubmit={(e) => {
          e.preventDefault()
          if (draft.trim()) add(draft)
        }}
      >
        <Field
          value={draft}
          list={listId}
          maxLength={60}
          placeholder={labels.length ? 'Add another' : 'Add a label, like Web design'}
          aria-label="Add a label"
          onChange={(e) => {
            setDraft(e.target.value)
            setError(null)
          }}
        />
        <datalist id={listId}>
          {offered.map((s) => (
            <option key={s} value={s} />
          ))}
        </datalist>
        <Button type="submit" variant="icon" icon={Plus} className="ledit__submit" aria-label="Add label" disabled={!draft.trim() || busy} />
      </form>
      {offered.length > 0 && (
        <div className="ledit__sugg">
          {offered.slice(0, 6).map((s) => (
            <Tag
              key={s}
              icon={<Plus aria-hidden />}
              onClick={() => {
                if (!busy) add(s)
              }}
            >
              {s}
            </Tag>
          ))}
        </div>
      )}
      {error && (
        <p className="ip-error" role="alert">
          {error}
        </p>
      )}
    </section>
  )
}
