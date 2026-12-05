'use client'

import { motion } from 'motion/react'
import { Layers, Trash2 } from 'lucide-react'
import { Button, Field } from '@/components/ui'
import { DUR, T } from '@/components/motion/tokens'

/**
 * Select mode's bar, floating at the foot of the wall: how many are ticked, a
 * bin that deletes them (after one confirm), and "Make a set", then a name for
 * the set.
 */
export function SelectBar({
  count,
  canMakeSet,
  confirming,
  deleteCount,
  withSets,
  naming,
  name,
  busy,
  error,
  reduced,
  onName,
  onNaming,
  onCreate,
  onConfirm,
  onDelete,
  onCancel,
}: {
  count: number
  /** Two or more loose images are ticked (a set cannot go inside a set). */
  canMakeSet: boolean
  confirming: boolean
  /** How many images the bin removes, counting the images inside ticked sets. */
  deleteCount: number
  withSets: boolean
  naming: boolean
  name: string
  busy: boolean
  error: string | null
  reduced: boolean
  onName: (name: string) => void
  onNaming: (naming: boolean) => void
  onCreate: () => void
  onConfirm: (confirming: boolean) => void
  onDelete: () => void
  onCancel: () => void
}) {
  const images = (n: number) => `${n} ${n === 1 ? 'image' : 'images'}`
  return (
    <motion.div
      className="isel glass glass--dense"
      role="region"
      aria-label="Selected images"
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0, transition: reduced ? { duration: DUR.reduced } : T.base }}
      exit={{ opacity: 0, y: 8, transition: reduced ? { duration: DUR.reduced } : T.exit }}
    >
      {confirming ? (
        <>
          <span className="isel__count" role="status">
            Delete {images(deleteCount)}?{withSets ? ' Sets go with the images in them.' : ''} This can&apos;t be undone.
          </span>
          <Button variant="danger" icon={Trash2} busy={busy} onClick={onDelete} autoFocus>
            Delete
          </Button>
          <Button variant="ghost" icon={null} disabled={busy} onClick={() => onConfirm(false)}>
            Keep
          </Button>
        </>
      ) : naming ? (
        <form
          className="isel__form"
          onSubmit={(e) => {
            e.preventDefault()
            onCreate()
          }}
        >
          <Field className="isel__name" autoFocus value={name} maxLength={120} placeholder="Name the set" aria-label="Set name" onChange={(e) => onName(e.target.value)} />
          <Button type="submit" icon={Layers} busy={busy} disabled={!name.trim()}>
            Create set
          </Button>
          <Button variant="ghost" icon={null} onClick={() => onNaming(false)}>
            Back
          </Button>
        </form>
      ) : (
        <>
          <span className="isel__count tnum" aria-live="polite">
            {count === 0 ? 'Tick images to delete them or make a set' : `${count} selected`}
          </span>
          <Button
            variant="icon"
            icon={Trash2}
            tone="danger"
            className="isel__bin"
            disabled={count === 0}
            aria-label={count === 0 ? 'Delete selected' : `Delete ${images(deleteCount)}`}
            title="Delete selected"
            onClick={() => onConfirm(true)}
          />
          <Button icon={Layers} disabled={!canMakeSet} onClick={() => onNaming(true)}>
            Make a set
          </Button>
          <Button variant="ghost" icon={null} onClick={onCancel}>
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
  )
}
