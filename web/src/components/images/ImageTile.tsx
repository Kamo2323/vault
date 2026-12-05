'use client'

import { useState, type CSSProperties, type MouseEvent } from 'react'
import { motion } from 'motion/react'
import { Check, ImageOff, Layers } from 'lucide-react'
import type { Item } from '@/lib/types'
import { itemToClaudeMarkdown } from '@/lib/shared/claude-md'
import { Palette } from '@/components/ui'
import { DUR, SPRING, T } from '@/components/motion/tokens'
import { CopyButton } from '@/components/items/CopyButton'
import { hexColors, safeImageSrc } from '@/components/items/safe'
import { dot, isSet, savedWhen } from './board'
import { ratioOf } from './pack'

/** A layout change that should not be seen: stepping from one image to the next inside the viewer. */
export const INSTANT = { duration: 0 } as const

/** The shared element: a tile's image and the viewer's image carry the same id, so one grows into the other. */
export const shotId = (tileId: string) => `shot-${tileId}`

/**
 * One image or set on the wall, at its true aspect ratio. Pressing it opens
 * the viewer (it is a real link to `?view=<id>`, so it can be opened in a new
 * tab). In select mode the whole tile is one tick box instead.
 */
export function ImageTile({
  item,
  members,
  site,
  href,
  vars,
  flow,
  viewed,
  recent,
  instant,
  eager,
  reduced,
  selecting,
  picked,
  onOpen,
  onPick,
}: {
  item: Item
  /** A set's images. */
  members?: Item[]
  site: string
  /** The address that opens this tile in the viewer. */
  href: string
  /** Where the tile sits, for every column count (see pack.ts). */
  vars: Record<string, string>
  /** Changes when the wall is re-ordered or filtered: the tile then slides to its new place. */
  flow: string
  /** Open in the viewer right now: marked with the white frame. */
  viewed: boolean
  /** The tile last opened: kept above its neighbours while its image travels back. */
  recent: boolean
  /** Skip the travel (stepping between images in the viewer). */
  instant: boolean
  /** In the first rows: load at once. The rest load as they come near, and then in the background. */
  eager: boolean
  reduced: boolean
  selecting: boolean
  picked: boolean
  onOpen: (id: string) => void
  onPick: (id: string) => void
}) {
  const [failed, setFailed] = useState(false)
  // A tile that is already in the viewer when the page arrives (a reload on ?view=) only shows its
  // still copy: mounted together, its image would take the viewer's place as the shared element.
  // It gets its travelling image the moment the viewer lets go of it.
  const [held, setHeld] = useState(viewed)
  if (held && !viewed) setHeld(false)
  const set = isSet(item)
  const count = item.meta.member_ids?.length ?? members?.length ?? 0
  const src = safeImageSrc(item.cover_url)
  const tint = hexColors(item.meta.palette)[0]
  const fade = { duration: reduced ? DUR.reduced : DUR.base }

  const open = (e: MouseEvent) => {
    // A new tab, a new window or a download is the browser's business
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return
    e.preventDefault()
    onOpen(item.id)
  }

  return (
    <motion.div
      className="it"
      role="listitem"
      style={vars as CSSProperties}
      data-on={viewed || undefined}
      data-recent={recent || undefined}
      data-set={set || undefined}
      data-picked={picked || undefined}
      layout="position"
      layoutDependency={flow}
      transition={{ layout: T.slow }}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1, transition: fade }}
      exit={{ opacity: 0, transition: { duration: reduced ? DUR.reduced : DUR.fast } }}
    >
      <a className="it__link" href={href} data-tile={item.id} aria-label={set ? `Open ${item.title}, a set of ${count} images` : `Open ${item.title}`} aria-current={viewed ? 'true' : undefined} inert={selecting} onClick={open}>
        {set && <span className="it__stack" aria-hidden />}
        <span className="it__frame" style={{ aspectRatio: String(ratioOf(item.meta)), ['--it-tint' as string]: tint }}>
          {src && !failed ? (
            <>
              {/* While its image is up in the viewer, a still copy keeps the tile's place on the wall */}
              {viewed && (
                // eslint-disable-next-line @next/next/no-img-element
                <img className="it__img" src={src} alt="" decoding="sync" onError={() => setFailed(true)} />
              )}
              {!held && (
                <motion.img
                  className="it__img"
                  layoutId={shotId(item.id)}
                  layoutDependency={viewed}
                  layoutCrossfade={false}
                  transition={instant ? INSTANT : SPRING}
                  src={src}
                  alt={item.cover_alt || item.title}
                  loading={eager ? 'eager' : 'lazy'}
                  decoding="async"
                  draggable={false}
                  onError={() => setFailed(true)}
                />
              )}
            </>
          ) : (
            <span className="it__missing">
              <ImageOff aria-hidden />
            </span>
          )}
          {set && (
            <span className="gbadge">
              <Layers aria-hidden />
              {count} images
            </span>
          )}
        </span>
        <span className="it__cap">
          <span className="it__title">{item.title}</span>
          <Palette colors={item.meta.palette} max={6} />
        </span>
        <span className="it__meta" suppressHydrationWarning>
          {dot(item.labels.slice(0, 2).join(', '), savedWhen(item.created_at))}
        </span>
      </a>
      {selecting ? (
        <button
          type="button"
          className="it__pick"
          aria-pressed={picked}
          aria-label={set ? `Select ${item.title}, a set of ${count} images` : `Select ${item.title}`}
          onClick={() => onPick(item.id)}
        >
          <span className="it__tick" aria-hidden>
            <Check />
          </span>
        </button>
      ) : (
        <CopyButton text={itemToClaudeMarkdown(item, site, members)} label="Copy for Claude" iconOnly className="it__copy" />
      )}
    </motion.div>
  )
}
