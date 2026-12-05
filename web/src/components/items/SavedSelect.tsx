'use client'

import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { useRouter } from 'next/navigation'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { Check, SquareMousePointer, Trash2 } from 'lucide-react'
import { api } from '@/lib/client/api'
import { Button } from '@/components/ui'
import { DUR, T } from '@/components/motion/tokens'

type Picking = { picking: boolean; picked: string[]; toggle: (id: string) => void }

const PickContext = createContext<Picking>({ picking: false, picked: [], toggle: () => {} })

/**
 * Select mode for a Saved list page: a Select button beside the filters, a tick
 * box over every card while selecting, and a bar at the foot with the count and
 * a bin that removes the ticked items (after one confirm, as it cannot be undone).
 * Wrap each card in <Pickable>.
 */
export function SavedSelection({
  filters,
  count,
  noun,
  children,
}: {
  /** The label filter, shown at the start of the same row. */
  filters?: ReactNode
  /** How many items the page shows; with none, there is nothing to select. */
  count: number
  /** What one and several are called on this page, lower case: ['skill', 'skills']. */
  noun: [one: string, many: string]
  children: ReactNode
}) {
  const router = useRouter()
  const reduced = useReducedMotion() ?? false
  const [picking, setPicking] = useState(false)
  const [picked, setPicked] = useState<string[]>([])
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const exit = () => {
    setPicking(false)
    setPicked([])
    setConfirming(false)
    setError(null)
  }
  const toggle = (id: string) => {
    setConfirming(false)
    setError(null)
    setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]))
  }

  // Escape leaves select mode (unless a menu or a field has it)
  useEffect(() => {
    if (!picking) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented || busy) return
      if (document.querySelector('[aria-haspopup][aria-expanded="true"]')) return
      if (e.target instanceof Element && e.target.closest('input, textarea, [contenteditable="true"], .dock')) return
      if (confirming) setConfirming(false)
      else exit()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [picking, confirming, busy])

  const remove = async () => {
    if (busy || picked.length === 0) return
    setBusy(true)
    setError(null)
    const failed: string[] = []
    for (const id of picked) {
      try {
        await api(`/api/items/${encodeURIComponent(id)}`, { method: 'DELETE' })
      } catch {
        failed.push(id)
      }
    }
    setBusy(false)
    router.refresh()
    if (failed.length === 0) {
      exit()
      return
    }
    setPicked(failed)
    setConfirming(false)
    setError(`${failed.length} of ${picked.length} could not be deleted. Try again.`)
  }

  const label = (n: number) => `${n} ${n === 1 ? noun[0] : noun[1]}`

  return (
    <PickContext.Provider value={{ picking, picked, toggle }}>
      {(filters || count > 0) && (
        <div className="lp-bar" data-picking={picking || undefined}>
          {filters}
          {count > 0 && (
            <Button
              variant="ghost"
              icon={picking ? Check : SquareMousePointer}
              className="lp-bar__select"
              aria-pressed={picking}
              onClick={() => (picking ? exit() : setPicking(true))}
            >
              {picking ? 'Done' : 'Select'}
            </Button>
          )}
        </div>
      )}

      <div className="pick-list" data-picking={picking || undefined}>
        {children}
      </div>

      <AnimatePresence>
        {picking && (
          <motion.div
            key="bar"
            className="isel glass glass--dense"
            role="region"
            aria-label={`Delete ${noun[1]}`}
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0, transition: reduced ? { duration: DUR.reduced } : T.base }}
            exit={{ opacity: 0, y: 8, transition: reduced ? { duration: DUR.reduced } : T.exit }}
          >
            {confirming ? (
              <>
                <span className="isel__count" role="status">
                  Delete {label(picked.length)}? This can&apos;t be undone.
                </span>
                <Button variant="danger" icon={Trash2} busy={busy} onClick={() => void remove()} autoFocus>
                  Delete
                </Button>
                <Button variant="ghost" icon={null} disabled={busy} onClick={() => setConfirming(false)}>
                  Keep
                </Button>
              </>
            ) : (
              <>
                <span className="isel__count tnum" aria-live="polite">
                  {picked.length === 0 ? `Tick the ${noun[1]} to delete` : `${picked.length} selected`}
                </span>
                <Button
                  variant="icon"
                  icon={Trash2}
                  tone="danger"
                  className="isel__bin"
                  disabled={picked.length === 0}
                  aria-label={picked.length === 0 ? 'Delete selected' : `Delete ${label(picked.length)}`}
                  title="Delete selected"
                  onClick={() => setConfirming(true)}
                />
                <Button variant="ghost" icon={null} onClick={exit}>
                  Cancel
                </Button>
              </>
            )}
            {error && (
              <span className="set-error isel__error" role="alert">
                {error}
              </span>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </PickContext.Provider>
  )
}

/** One card on a Saved list page. While selecting, the whole card is one tick box. */
export function Pickable({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  const { picking, picked, toggle } = useContext(PickContext)
  const on = picked.includes(id)
  return (
    <div className="pick" data-picked={(picking && on) || undefined}>
      <div className="pick__in" inert={picking || undefined}>
        {children}
      </div>
      {picking && (
        <button type="button" className="pick__box" aria-pressed={on} aria-label={`Select ${title}`} onClick={() => toggle(id)}>
          <span className="pick__tick" aria-hidden>
            <Check />
          </span>
        </button>
      )}
    </div>
  )
}
