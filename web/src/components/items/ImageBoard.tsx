'use client'

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { AnimatePresence, animate, useReducedMotion } from 'motion/react'
import { Images } from 'lucide-react'
import { api } from '@/lib/client/api'
import type { Item } from '@/lib/types'
import { Button, EmptyState } from '@/components/ui'
import { SPRING } from '@/components/motion/tokens'
import { BoardControls } from '@/components/images/BoardControls'
import { ImageViewer } from '@/components/images/ImageViewer'
import { ImageWall } from '@/components/images/ImageWall'
import { SelectBar } from '@/components/images/SelectBar'
import { findStop, isSet, pageTop, readBoard, stopId, stops, topTags, visibleTiles, withParams, writeParams, type BoardState } from '@/components/images/board'

/**
 * Saved > Images, from the control row down: the wall of every image and set,
 * the viewer that opens above it, and select mode for making sets.
 *
 * The viewer, the tag, the Sets choice and the sort all live in the address
 * (`?view=<id>&tag=&sets=&sort=`), written with the History API so the server
 * is not asked for the page again. Opening the viewer adds a history step, so
 * Back closes it; everything else replaces the current step. The label filter
 * (`filters`, from the page) is a real navigation and is left as it is.
 */
export function ImageBoard({
  items,
  site,
  members,
  filters,
}: {
  items: Item[]
  site: string
  members: Record<string, Item[]>
  filters?: ReactNode
}) {
  const router = useRouter()
  const params = useSearchParams()
  const search = params.toString()
  const reduced = useReducedMotion() ?? false

  const [selecting, setSelecting] = useState(false)
  const [picked, setPicked] = useState<string[]>([])
  const [naming, setNaming] = useState(false)
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [confirming, setConfirming] = useState(false)

  const state = useMemo(() => readBoard(new URLSearchParams(search)), [search])
  const tiles = useMemo(() => visibleTiles(items, members, state), [items, members, state])
  const all = useMemo(() => stops(tiles, members), [tiles, members])
  const tags = useMemo(() => topTags(items, members), [items, members])
  const sets = useMemo(() => items.filter(isSet), [items])

  // Select mode has the wall to itself
  const at = selecting ? -1 : findStop(all, state.view)
  const stop = at >= 0 ? all[at] : null
  const tileId = stop ? stop.tile.id : null
  const shownId = stop ? stop.shown.id : null

  // Going from one image to another inside the viewer is a cut, not a journey to the wall and back
  const lastShown = useRef<string | null>(shownId)
  const instant = lastShown.current !== null && shownId !== null && lastShown.current !== shownId
  useEffect(() => {
    lastShown.current = shownId
  }, [shownId])

  // The tile last opened stays above its neighbours, so its image is not hidden on the way back
  const [recent, setRecent] = useState<string | null>(tileId)
  if (tileId && tileId !== recent) setRecent(tileId)

  // ----- The address -----

  /** The query (without `view`) at the moment the viewer added its history step; null when it added none. */
  const pushed = useRef<string | null>(null)
  /** True when the next change of the viewer comes from a press here, not from Back or a reload. */
  const byUser = useRef(false)

  const show = (id: string | null) => {
    byUser.current = true
    const rest = withParams(window.location.search, { view: null })
    if (id === null) {
      if (pushed.current !== null && pushed.current === rest) {
        // Take back the step the viewer added. The scroll is moved here, in step with the image.
        const before = window.history.scrollRestoration
        window.history.scrollRestoration = 'manual'
        window.addEventListener('popstate', () => setTimeout(() => (window.history.scrollRestoration = before), 0), { once: true })
        window.history.back()
      } else {
        writeParams({ view: null }, 'replace')
      }
      pushed.current = null
    } else if (stop) {
      writeParams({ view: id }, 'replace')
    } else {
      pushed.current = rest
      writeParams({ view: id }, 'push')
    }
  }

  const step = (by: number) => {
    // From the address, not from the last render: two quick presses must move two images
    const now = findStop(all, new URLSearchParams(window.location.search).get('view'))
    const next = all[now + by]
    if (stop && now >= 0 && next) show(stopId(next))
  }

  /** Changes a filter. If the open image would drop off the wall, the viewer closes with it. */
  const filter = (patch: Partial<Pick<BoardState, 'tag' | 'sets' | 'sort'>>) => {
    const next = { ...state, ...patch }
    const left = visibleTiles(items, members, next)
    const out: Record<string, string | null> = {
      tag: next.tag,
      sets: next.sets === 'all' ? null : next.sets,
      sort: next.sort === 'new' ? null : next.sort,
    }
    if (stop && !left.includes(stop.tile)) out.view = null
    writeParams(out, 'replace')
  }

  // ----- Scroll and focus follow the viewer -----

  const slot = useRef<HTMLDivElement>(null)
  const glideStop = useRef<(() => void) | null>(null)
  const glide = useCallback(
    (to: number) => {
      glideStop.current?.()
      const from = window.scrollY
      const target = Math.max(0, Math.min(to, document.documentElement.scrollHeight - window.innerHeight))
      if (Math.abs(target - from) < 2) return
      if (reduced) {
        window.scrollTo({ top: target, behavior: 'instant' })
        return
      }
      // The same spring as the image, so on screen the image travels in a straight line while the page moves
      const run = animate(from, target, { ...SPRING, onUpdate: (v) => window.scrollTo({ top: v, behavior: 'instant' }) })
      const halt = () => run.stop()
      window.addEventListener('wheel', halt, { once: true, passive: true })
      window.addEventListener('touchstart', halt, { once: true, passive: true })
      glideStop.current = halt
    },
    [reduced],
  )
  useEffect(() => () => glideStop.current?.(), [])

  const prevTile = useRef<string | null | undefined>(undefined)
  /** Where the page was when the viewer opened, and where it was moved to, so closing can put it back. */
  const opened = useRef<{ tile: string; from: number; to: number } | null>(null)
  useLayoutEffect(() => {
    const prev = prevTile.current
    prevTile.current = tileId
    const user = byUser.current
    byUser.current = false
    const root = slot.current
    if (prev === undefined || !root || Boolean(prev) === Boolean(tileId)) return
    const pad = parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 80
    const y = window.scrollY
    const vh = window.innerHeight

    if (tileId) {
      // Opened: bring the panel under the top bar if it is not all on screen
      const panel = root.querySelector<HTMLElement>('.iv')
      const top = pageTop(root) - pad
      const bottom = pageTop(root) + (panel?.offsetHeight ?? 420) + 16
      const to = y > top ? top : bottom > y + vh ? Math.min(top, bottom - vh) : y
      opened.current = { tile: tileId, from: y, to }
      glide(to)
      if (user) panel?.focus({ preventScroll: true })
      return
    }

    // Closed: back to the tile, and to where the page was if nothing has moved since
    const link = prev ? root.parentElement?.querySelector<HTMLElement>(`[data-tile="${CSS.escape(prev)}"]`) : null
    const was = opened.current
    opened.current = null
    if (!link) return
    const top = pageTop(link)
    const h = link.offsetHeight
    if (was && was.tile === prev && Math.abs(y - was.to) < 4) glide(was.from)
    else if (top - pad < y || top + h > y + vh) glide(top - Math.max(pad, (vh - h) / 2))
    // Also after Back, when the keyboard was inside the viewer that has just gone
    if (user || root.contains(document.activeElement)) link.focus({ preventScroll: true })
  }, [tileId, glide])

  // Escape closes, the arrows step. Not while typing, and not while a menu is open.
  const keys = useRef({ close: () => {}, step: (_by: number) => {} })
  useEffect(() => {
    keys.current = { close: () => show(null), step }
  })
  const open = stop !== null
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return
      if (e.key !== 'Escape' && e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
      const target = e.target instanceof Element ? e.target : null
      if (target?.closest('input, textarea, select, [contenteditable="true"], .dock')) return
      if (document.querySelector('[aria-haspopup][aria-expanded="true"]')) return
      e.preventDefault()
      if (e.key === 'Escape') keys.current.close()
      else keys.current.step(e.key === 'ArrowLeft' ? -1 : 1)
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [open])

  // ----- Select mode -----

  const exit = () => {
    setSelecting(false)
    setPicked([])
    setNaming(false)
    setName('')
    setError(null)
    setConfirming(false)
  }
  const select = (first?: string) => {
    if (stop) show(null)
    setPicked(first ? [first] : [])
    setSelecting(true)
  }
  const toggle = (id: string) => {
    setConfirming(false)
    setError(null)
    setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]))
  }
  const setIds = useMemo(() => new Set(sets.map((s) => s.id)), [sets])
  const pickedSets = picked.filter((id) => setIds.has(id))
  // What the bin removes: each ticked image, and each ticked set with the images in it
  const doomed = picked.reduce((n, id) => n + (setIds.has(id) ? (members[id]?.length ?? 0) : 1), 0)
  const remove = async () => {
    if (busy || picked.length === 0) return
    setBusy(true)
    setError(null)
    const failed: string[] = []
    for (const id of picked) {
      try {
        // A set goes first (that frees its images), then the images that were in it
        await api(`/api/items/${encodeURIComponent(id)}`, { method: 'DELETE' })
        for (const m of setIds.has(id) ? (members[id] ?? []) : []) await api(`/api/items/${encodeURIComponent(m.id)}`, { method: 'DELETE' })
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
  const create = async () => {
    if (busy || !name.trim() || picked.length < 2 || pickedSets.length > 0) return
    setBusy(true)
    setError(null)
    try {
      await api('/api/groups', { method: 'POST', json: { title: name.trim(), item_ids: picked } })
      exit()
      router.refresh()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not make a set of those.')
    } finally {
      setBusy(false)
    }
  }

  const filtered = state.tag !== null || state.sets !== 'all'

  return (
    <div className="ib" data-selecting={selecting || undefined}>
      <BoardControls
        filters={filters}
        tags={tags}
        state={state}
        canSelect={items.length > 0}
        selecting={selecting}
        onTag={(t) => filter({ tag: state.tag === t ? null : t })}
        onSets={(v) => filter({ sets: v })}
        onSort={(v) => filter({ sort: v })}
        onSelecting={(on) => (on ? select() : exit())}
      />

      <div className="ib__slot" ref={slot}>
        <AnimatePresence mode="popLayout" initial={false}>
          {stop && (
            <ImageViewer
              key="viewer"
              stop={stop}
              tileCount={tiles.length}
              site={site}
              members={isSet(stop.tile) ? (members[stop.tile.id] ?? []) : []}
              sets={sets}
              tag={state.tag}
              instant={instant}
              reduced={reduced}
              hasPrev={at > 0}
              hasNext={at < all.length - 1}
              onPrev={() => step(-1)}
              onNext={() => step(1)}
              onClose={() => show(null)}
              onShow={(id) => show(id)}
              onTag={(t) => filter({ tag: state.tag === t ? null : t })}
              onStartSet={(id) => select(id)}
              onChanged={() => router.refresh()}
            />
          )}
        </AnimatePresence>
      </div>

      {tiles.length === 0 ? (
        <EmptyState
          icon={<Images />}
          title={state.sets === 'only' && !state.tag ? 'No sets yet' : 'Nothing matches'}
          action={
            <Button variant="ghost" icon={null} onClick={() => filter({ tag: null, sets: 'all' })}>
              Show every image
            </Button>
          }
        >
          {state.sets === 'only' && !state.tag
            ? 'A set keeps images that belong together as one. Press Select, tick two or more images, then Make a set.'
            : filtered
              ? 'No image here carries that tag and that Sets choice together.'
              : 'There is nothing to show.'}
        </EmptyState>
      ) : (
        <ImageWall
          tiles={tiles}
          members={members}
          site={site}
          search={search}
          viewedTile={tileId}
          recentTile={recent}
          instant={instant}
          reduced={reduced}
          selecting={selecting}
          picked={picked}
          slide={shownId ?? ''}
          onOpen={(id) => show(id)}
          onPick={toggle}
        />
      )}

      <AnimatePresence>
        {selecting && (
          <SelectBar
            key="select"
            count={picked.length}
            canMakeSet={picked.length >= 2 && pickedSets.length === 0}
            confirming={confirming}
            deleteCount={doomed}
            withSets={pickedSets.length > 0}
            naming={naming}
            name={name}
            busy={busy}
            error={error}
            reduced={reduced}
            onName={setName}
            onNaming={setNaming}
            onCreate={() => void create()}
            onConfirm={setConfirming}
            onDelete={() => void remove()}
            onCancel={exit}
          />
        )}
      </AnimatePresence>
    </div>
  )
}
