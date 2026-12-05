'use client'

import { useEffect, useId, useLayoutEffect, useRef, useState, type Ref } from 'react'
import { AnimatePresence, motion, useIsPresent } from 'motion/react'
import { ArrowRight, ArrowUpRight, ChevronLeft, ChevronRight, ImageOff, Layers, Plus, X } from 'lucide-react'
import type { Item } from '@/lib/types'
import { itemToClaudeMarkdown } from '@/lib/shared/claude-md'
import { Button, Palette, POP_ITEM, Tag, usePopover } from '@/components/ui'
import { DUR, SPRING, T } from '@/components/motion/tokens'
import { api } from '@/lib/client/api'
import { CopyButton } from '@/components/items/CopyButton'
import { RemoveFromGroup } from '@/components/items/GroupControls'
import { Credit } from '@/components/items/bits'
import { hexColors, safeHttpUrl, safeImageSrc } from '@/components/items/safe'
import { savedWhen, sourceWords, type Stop } from './board'
import { INSTANT, shotId } from './ImageTile'
import { ratioOf } from './pack'

/** The large image. Its box has the image's own shape, so the travel from the wall never squashes it. */
function Shot({ stop, instant }: { stop: Stop; instant: boolean }) {
  const { shown, tile } = stop
  const sized = Boolean(shown.meta.width && shown.meta.height)
  const [natural, setNatural] = useState<number | null>(null)
  const [failed, setFailed] = useState(false)
  // Captured once: an image that arrives by a step fades in; one that arrives from the wall travels
  const [stepped] = useState(instant)
  const src = safeImageSrc(shown.cover_url)

  // An image saved without its size: the copy already loaded on the wall knows its shape
  useLayoutEffect(() => {
    if (sized || !src) return
    const onWall = [...document.querySelectorAll<HTMLImageElement>('.iw img, .iv__thumb img')].find((img) => img.getAttribute('src') === src && img.naturalWidth > 0)
    if (onWall) setNatural(onWall.naturalWidth / onWall.naturalHeight)
  }, [sized, src])

  const ratio = sized ? ratioOf(shown.meta) : (natural ?? ratioOf(shown.meta))
  return (
    <div className="iv__shot" data-stepped={stepped || undefined} style={{ ['--iv-ar' as string]: String(ratio) }}>
      {src && !failed ? (
        <motion.img
          className="iv__img"
          layoutId={shotId(tile.id)}
          layoutCrossfade={false}
          transition={instant ? INSTANT : SPRING}
          src={src}
          alt={shown.cover_alt || shown.title}
          decoding="sync"
          draggable={false}
          onLoad={(e) => {
            const img = e.currentTarget
            if (!sized && img.naturalWidth > 0) setNatural(img.naturalWidth / img.naturalHeight)
          }}
          onError={() => setFailed(true)}
        />
      ) : (
        <span className="iv__img iv__missing">
          <ImageOff aria-hidden />
        </span>
      )}
    </div>
  )
}

/** "Add to a set": the sets there are, and a way to start a new one from this image. */
function AddToSet({ image, sets, onStartSet, onChanged }: { image: Item; sets: Item[]; onStartSet: (id: string) => void; onChanged: () => void }) {
  const id = useId()
  const pop = usePopover()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const add = async (set: Item) => {
    setBusy(true)
    setError(null)
    try {
      await api(`/api/groups/${set.id}`, { method: 'PATCH', json: { add: [image.id] } })
      pop.close(true)
      onChanged()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not add it to that set.')
    } finally {
      setBusy(false)
    }
  }

  // No sets yet: go straight to picking the images that belong with this one
  if (sets.length === 0) {
    return (
      <Button variant="quiet" icon={Plus} iconSide="start" className="iv__add" onClick={() => onStartSet(image.id)}>
        Add to a set
      </Button>
    )
  }

  return (
    <div
      className="iv__add ui-select"
      ref={pop.root}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) pop.setOpen(false)
      }}
    >
      <Button
        ref={pop.trigger as Ref<HTMLButtonElement | HTMLAnchorElement>}
        variant="quiet"
        icon={Plus}
        iconSide="start"
        busy={busy}
        aria-haspopup="menu"
        aria-expanded={pop.open}
        aria-controls={pop.open ? id : undefined}
        onClick={(e) => {
          if (!pop.open && e.detail === 0) pop.focusOnOpen.current = 'first'
          pop.setOpen((o) => !o)
        }}
        onKeyDown={pop.onTriggerKeyDown}
      >
        Add to a set
      </Button>
      <AnimatePresence>
        {pop.open && (
          <motion.div
            key="sets"
            id={id}
            ref={pop.panel}
            className="ui-pop glass glass--dense iv__sets"
            data-align="end"
            role="menu"
            aria-label="Add to a set"
            tabIndex={-1}
            onKeyDown={pop.onPanelKeyDown}
            initial={{ opacity: 0, y: 4, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1, transition: T.base }}
            exit={{ opacity: 0, transition: T.exit }}
          >
            <div className="ui-pop__list">
              {sets.map((set) => (
                <button key={set.id} type="button" className="ui-pop__item" role="menuitem" disabled={busy} onClick={() => void add(set)} {...{ [POP_ITEM]: '' }}>
                  <Layers aria-hidden />
                  <span className="iv__setname">{set.title}</span>
                  <span className="ui-pop__end">{set.meta.member_ids?.length ?? 0}</span>
                </button>
              ))}
              <div className="ui-pop__rule" role="separator" />
              <button
                type="button"
                className="ui-pop__item"
                role="menuitem"
                onClick={() => {
                  pop.close()
                  onStartSet(image.id)
                }}
                {...{ [POP_ITEM]: '' }}
              >
                <Plus aria-hidden />
                <span>Start a new set</span>
              </button>
            </div>
            {error && (
              <p className="set-error" role="alert">
                {error}
              </p>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

/** What is inside the panel. Split from it so it can tell when the panel is on its way out. */
function ViewerBody({
  stop,
  tileCount,
  site,
  members,
  sets,
  tag,
  instant,
  hasPrev,
  hasNext,
  onPrev,
  onNext,
  onClose,
  onShow,
  onTag,
  onStartSet,
  onChanged,
}: ViewerProps) {
  const present = useIsPresent()
  const { tile, shown, index, of } = stop
  const inSet = of > 1 || Boolean(tile.meta.member_ids)
  const labels = (shown.labels.length ? shown.labels : tile.labels).slice(0, 2)
  const fonts = shown.meta.fonts?.filter(Boolean).join(', ')
  const source = safeHttpUrl(shown.source_url)
  const from = sourceWords(shown)
  const hasPalette = hexColors(shown.meta.palette).length > 0

  // Adding to a set or taking out of one swaps the button that was pressed for another:
  // keep the keyboard in the viewer instead of dropping it to the top of the page
  const inner = useRef<HTMLDivElement>(null)
  const wasInSet = useRef(inSet)
  useEffect(() => {
    if (wasInSet.current === inSet) return
    wasInSet.current = inSet
    if (document.activeElement === document.body) inner.current?.closest<HTMLElement>('.iv')?.focus({ preventScroll: true })
  }, [inSet])

  return (
    <div className="iv__in" ref={inner} data-leaving={!present || undefined}>
      <div className="iv__stage">
        <Shot key={shown.id} stop={stop} instant={instant} />
        {inSet && members.length > 0 && (
          <div className="iv__set">
            <p className="iv__sethead">
              <Layers aria-hidden />
              <span className="iv__setname">{tile.title}</span>
              <span className="iv__setat tnum">
                {index + 1} of {of}
              </span>
            </p>
            <div className="iv__strip" role="group" aria-label={`Images in ${tile.title}`}>
              {members.map((m) => {
                const thumb = safeImageSrc(m.cover_url)
                return (
                  <button key={m.id} type="button" className="iv__thumb" aria-label={`Show ${m.title}`} aria-current={m.id === shown.id ? 'true' : undefined} onClick={() => onShow(m.id)}>
                    {thumb ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={thumb} alt="" decoding="async" draggable={false} style={{ aspectRatio: String(Math.min(Math.max(ratioOf(m.meta), 0.6), 1.8)) }} />
                    ) : (
                      <ImageOff aria-hidden />
                    )}
                  </button>
                )
              })}
            </div>
          </div>
        )}
      </div>

      <div className="iv__body">
        <div className="iv__top">
          <div className="iv__labels">
            {labels.map((l) => (
              <Tag key={l}>{l}</Tag>
            ))}
          </div>
          <span className="iv__pos tnum">
            {stop.tileIndex + 1} of {tileCount}
          </span>
          <Button variant="icon" icon={ChevronLeft} aria-label="Previous image" disabled={!hasPrev} onClick={onPrev} />
          <Button variant="icon" icon={ChevronRight} nudge="none" aria-label="Next image" disabled={!hasNext} onClick={onNext} />
          <Button variant="icon" icon={X} aria-label="Close the viewer" className="iv__close" onClick={onClose} />
        </div>

        <h2 className="iv__title">{shown.title}</h2>
        {shown.tagline && <p className="iv__line">{shown.tagline}</p>}
        <Credit item={shown} />

        {hasPalette && (
          <div className="iv__palette">
            <p className="iv__label">Palette</p>
            <Palette colors={shown.meta.palette} variant="bars" hex />
          </div>
        )}

        <dl className="iv__facts" data-fonts={fonts ? '' : undefined}>
          {fonts && (
            <div>
              <dt className="iv__label">Fonts</dt>
              <dd title={fonts}>{fonts}</dd>
            </div>
          )}
          <div>
            <dt className="iv__label">Saved</dt>
            <dd suppressHydrationWarning>{savedWhen(shown.created_at, true)}</dd>
          </div>
          {from && (
            <div>
              <dt className="iv__label">Source</dt>
              <dd>{from}</dd>
            </div>
          )}
        </dl>

        {shown.tags.length > 0 && (
          <div className="iv__tags" role="group" aria-label="Tags: press one to filter the wall">
            {shown.tags.slice(0, 8).map((t) => (
              <Tag key={t} pressed={tag === t} onClick={() => onTag(t)}>
                {t}
              </Tag>
            ))}
          </div>
        )}

        <div className="iv__actions">
          <CopyButton text={itemToClaudeMarkdown(tile, site, members)} label={inSet ? 'Copy set for Claude' : 'Copy for Claude'} variant="fill" />
          {source && (
            <Button variant="ghost" href={source} icon={ArrowUpRight}>
              Open source
            </Button>
          )}
          <Button variant="ghost" href={`/item/${tile.id}`} icon={ArrowRight}>
            Open the full page
          </Button>
          {inSet ? (
            tile.id !== shown.id && (
              <span className="iv__add">
                <RemoveFromGroup groupId={tile.id} imageId={shown.id} title={shown.title} stay />
              </span>
            )
          ) : (
            <AddToSet image={shown} sets={sets} onStartSet={onStartSet} onChanged={onChanged} />
          )}
        </div>
      </div>
    </div>
  )
}

type ViewerProps = {
  /** The image being shown and the tile that holds it. */
  stop: Stop
  /** How many tiles are on the wall, for "4 of 12". */
  tileCount: number
  site: string
  /** The images of the set being shown; empty for a single image. */
  members: Item[]
  /** Every set on the page, for "Add to a set". */
  sets: Item[]
  /** The tag the wall is filtered by, if any. */
  tag: string | null
  /** This render is a step between images: nothing travels. */
  instant: boolean
  hasPrev: boolean
  hasNext: boolean
  onPrev: () => void
  onNext: () => void
  onClose: () => void
  /** Show one image of the set. */
  onShow: (id: string) => void
  onTag: (tag: string) => void
  /** Start select mode with this image already ticked. */
  onStartSet: (id: string) => void
  /** Something was saved: ask the server for the page again. */
  onChanged: () => void
}

/**
 * The viewer: a glass panel above the wall, in the page. The image on the
 * left, everything known about it on the right. It is a region, not a dialog:
 * the wall under it stays in reach.
 */
export function ImageViewer({ ref, reduced, ...props }: ViewerProps & { ref?: Ref<HTMLElement>; reduced: boolean }) {
  return (
    <motion.section
      ref={ref}
      className="iv glass"
      aria-label={`${props.stop.shown.title}: image viewer`}
      tabIndex={-1}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1, transition: { duration: reduced ? DUR.reduced : DUR.base } }}
      exit={{ opacity: 0, transition: { duration: reduced ? DUR.reduced : DUR.fast } }}
    >
      <ViewerBody {...props} />
    </motion.section>
  )
}
