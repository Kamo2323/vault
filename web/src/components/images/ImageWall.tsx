'use client'

import { useEffect, useMemo, useRef, type CSSProperties } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import type { Item } from '@/lib/types'
import { SPRING } from '@/components/motion/tokens'
import { isSet, withParams, type Members } from './board'
import { ImageTile } from './ImageTile'
import { packAll, ratioOf, slotVars, wallVars, WALL } from './pack'

/** How many tiles load at once: the first two rows of a four-column wall. */
const EAGER = 8

/**
 * Loads the next few rows of the wall in the background, a few at a time
 * and in order, once the first rows are in. Without it an image far down is
 * only fetched when it comes near the screen, and shows its tinted placeholder
 * until then. Skipped when the browser asks to save data.
 */
const WARM_AHEAD = 24

function useWarmImages(root: React.RefObject<HTMLDivElement | null>, key: string) {
  useEffect(() => {
    const conn = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection
    if (conn?.saveData) return
    let stopped = false
    let timer: ReturnType<typeof setTimeout> | undefined
    const run = async () => {
      // A few rows ahead only: the rest stay lazy and load as he scrolls to them
      const pending = [...(root.current?.querySelectorAll<HTMLImageElement>('img[loading="lazy"]') ?? [])].slice(0, WARM_AHEAD)
      for (let i = 0; i < pending.length && !stopped; i += 4) {
        await Promise.all(
          pending.slice(i, i + 4).map(
            (img) =>
              new Promise<void>((done) => {
                if (img.complete) return done()
                const finish = () => {
                  clearTimeout(limit)
                  done()
                }
                // A slow image does not hold the queue for more than a few seconds
                const limit = setTimeout(finish, 6000)
                img.addEventListener('load', finish, { once: true })
                img.addEventListener('error', finish, { once: true })
                img.loading = 'eager'
              }),
          ),
        )
      }
    }
    const start = () => {
      timer = setTimeout(() => void run(), 400)
    }
    if (document.readyState === 'complete') start()
    else window.addEventListener('load', start, { once: true })
    return () => {
      stopped = true
      clearTimeout(timer)
      window.removeEventListener('load', start)
    }
  }, [root, key])
}

/**
 * The wall: every image and set at its true aspect ratio, in four, three, two
 * or one column by the room it has. Placement is plain arithmetic (pack.ts),
 * so the server draws it and nothing moves as the images load.
 */
export function ImageWall({
  tiles,
  members,
  site,
  search,
  viewedTile,
  recentTile,
  instant,
  reduced,
  selecting,
  picked,
  slide,
  onOpen,
  onPick,
}: {
  tiles: Item[]
  members: Members
  site: string
  /** The current query string, so each tile's link keeps the other filters. */
  search: string
  viewedTile: string | null
  recentTile: string | null
  instant: boolean
  reduced: boolean
  selecting: boolean
  picked: string[]
  /** Changes when the viewer opens, closes or changes height: the wall then slides to its new place as one piece. */
  slide: string
  onOpen: (id: string) => void
  onPick: (id: string) => void
}) {
  const root = useRef<HTMLDivElement>(null)
  const flow = tiles.map((t) => t.id).join(' ')
  const packs = useMemo(() => packAll(tiles.map((t) => ({ ratio: ratioOf(t.meta), extra: isSet(t) ? WALL.stack : 0 }))), [tiles])
  useWarmImages(root, flow)

  return (
    <div className="iw-box" ref={root}>
      <motion.div className="iw" role="list" aria-label="Images" style={wallVars(packs) as CSSProperties} layout="position" layoutDependency={slide} transition={{ layout: SPRING }}>
        <AnimatePresence initial={false}>
          {tiles.map((item, i) => (
            <ImageTile
              key={item.id}
              item={item}
              members={members[item.id]}
              site={site}
              href={withParams(search, { view: item.id }) || '?'}
              vars={slotVars(packs, i)}
              flow={flow}
              viewed={viewedTile === item.id}
              recent={recentTile === item.id}
              instant={instant}
              eager={i < EAGER}
              reduced={reduced}
              selecting={selecting}
              picked={picked.includes(item.id)}
              onOpen={onOpen}
              onPick={onPick}
            />
          ))}
        </AnimatePresence>
      </motion.div>
    </div>
  )
}
