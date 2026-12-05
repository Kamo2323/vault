// What the image board works out from its items and the address bar: the
// words on a tile, the tags worth offering, the filters, and the URL state.

import type { Item } from '@/lib/types'
import { shortDate, sourceLabel } from '@/components/items/format'
import { TIME_ZONE } from '@/lib/shared/owner-client'

export type Members = Record<string, Item[]>

export const isSet = (item: Pick<Item, 'meta'>) => Array.isArray(item.meta.member_ids)

export function setCount(item: Item, members: Members): number {
  return item.meta.member_ids?.length ?? members[item.id]?.length ?? 0
}

export const dot = (...parts: (string | null | undefined | false)[]) => parts.filter(Boolean).join(' · ')

// One time zone for "Today" on the server and in the browser, so the two never disagree (as cards.tsx does)
// (the configured zone; unset means the runtime's own, which on this computer is the same for both)
const ZONE = TIME_ZONE
const DAY = new Intl.DateTimeFormat('en-CA', { timeZone: ZONE, year: 'numeric', month: '2-digit', day: '2-digit' })
const TIME = new Intl.DateTimeFormat('en-GB', { timeZone: ZONE, hour: '2-digit', minute: '2-digit', hour12: false })

/** "Today", "Yesterday" or "13 Nov 2026"; with `time`, "Today, 09:33". */
export function savedWhen(iso: string | null | undefined, time = false): string {
  const t = iso ? Date.parse(iso) : NaN
  if (Number.isNaN(t)) return ''
  const now = Date.now()
  const day = DAY.format(t)
  const at = time ? `, ${TIME.format(t)}` : ''
  if (day === DAY.format(now)) return `Today${at}`
  if (day === DAY.format(now - 86_400_000)) return `Yesterday${at}`
  return shortDate(iso)
}

/** Where an image came from, in a word or two: "X post", "Instagram", "dribbble.com". */
export function sourceWords(item: Pick<Item, 'source_platform' | 'source_url'>): string {
  if (item.source_platform === 'x') return 'X post'
  return sourceLabel(item) ?? ''
}

const plain = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '')

/** A tile's tags: its own, and for a set those of the images in it. */
export function tagsOf(item: Item, members: Members): string[] {
  if (!isSet(item)) return item.tags
  const all = new Set(item.tags)
  for (const m of members[item.id] ?? []) for (const t of m.tags) all.add(t)
  return [...all]
}

/**
 * The tags worth a chip: the most used on the page, most used first. A tag
 * that only repeats one of his labels ("landing-page" beside the label
 * "Landing page") is left out, since the label filter already does that job.
 */
export function topTags(items: Item[], members: Members, max = 6): string[] {
  const labels = new Set<string>()
  for (const i of items) for (const l of i.labels) labels.add(plain(l))
  const counts = new Map<string, number>()
  for (const i of items) for (const t of tagsOf(i, members)) if (!labels.has(plain(t))) counts.set(t, (counts.get(t) ?? 0) + 1)
  return [...counts.entries()]
    .filter(([, n]) => n < items.length || items.length === 1)
    .sort((x, y) => y[1] - x[1])
    .slice(0, max)
    .map(([t]) => t)
}

export type SetsFilter = 'all' | 'only' | 'loose'
export type Sort = 'new' | 'old' | 'title'

export const SETS_OPTIONS: { value: SetsFilter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'only', label: 'Only sets' },
  { value: 'loose', label: 'Not in a set' },
]

export const SORT_OPTIONS: { value: Sort; label: string }[] = [
  { value: 'new', label: 'Newest first' },
  { value: 'old', label: 'Oldest first' },
  { value: 'title', label: 'Title, A to Z' },
]

export type BoardState = { view: string | null; tag: string | null; sets: SetsFilter; sort: Sort }

type Readable = { get(name: string): string | null }

/** Reads the board's state from the query string. Anything it does not recognise falls back to the default. */
export function readBoard(params: Readable): BoardState {
  const sets = params.get('sets')
  const sort = params.get('sort')
  return {
    view: params.get('view')?.slice(0, 200) || null,
    tag: params.get('tag')?.slice(0, 100) || null,
    sets: sets === 'only' || sets === 'loose' ? sets : 'all',
    sort: sort === 'old' || sort === 'title' ? sort : 'new',
  }
}

/** The query string with some of the board's parameters changed; everything else (the label filter) is kept. */
export function withParams(current: string, patch: Record<string, string | null>): string {
  const params = new URLSearchParams(current)
  for (const [key, value] of Object.entries(patch)) {
    if (value === null) params.delete(key)
    else params.set(key, value)
  }
  const qs = params.toString()
  return qs ? `?${qs}` : ''
}

/** Changes the address without asking the server for the page again. `push` adds a step Back can undo. */
export function writeParams(patch: Record<string, string | null>, mode: 'push' | 'replace') {
  const { pathname, search, hash } = window.location
  const url = `${pathname}${withParams(search, patch)}${hash}`
  if (mode === 'push') window.history.pushState(null, '', url)
  else window.history.replaceState(null, '', url)
}

/** The tiles the filters leave, in the chosen order. `items` arrives newest first. */
export function visibleTiles(items: Item[], members: Members, state: Pick<BoardState, 'tag' | 'sets' | 'sort'>): Item[] {
  let out = items
  if (state.sets === 'only') out = out.filter(isSet)
  else if (state.sets === 'loose') out = out.filter((i) => !isSet(i))
  if (state.tag) {
    const want = state.tag
    out = out.filter((i) => tagsOf(i, members).includes(want))
  }
  if (state.sort === 'old') out = [...out].reverse()
  else if (state.sort === 'title') out = [...out].sort((x, y) => x.title.localeCompare(y.title, 'en-GB', { sensitivity: 'base', numeric: true }))
  return out
}

/** One stop for the previous and next buttons: an image, and the tile on the wall that holds it. */
export type Stop = { tile: Item; shown: Item; index: number; of: number; tileIndex: number }

/** Every image the viewer can show, in wall order. A set's images follow one another. */
export function stops(tiles: Item[], members: Members): Stop[] {
  const out: Stop[] = []
  tiles.forEach((tile, tileIndex) => {
    const inside = isSet(tile) ? (members[tile.id] ?? []) : []
    if (inside.length === 0) out.push({ tile, shown: tile, index: 0, of: 1, tileIndex })
    else inside.forEach((shown, index) => out.push({ tile, shown, index, of: inside.length, tileIndex }))
  })
  return out
}

/** Which stop `?view=<id>` means: a tile by its id (a set opens on its first image), or one image inside a set. */
export function findStop(all: Stop[], view: string | null): number {
  if (!view) return -1
  const byTile = all.findIndex((s) => s.tile.id === view)
  if (byTile >= 0) return byTile
  return all.findIndex((s) => s.shown.id === view)
}

/** The id that goes in `?view=` for a stop: the tile for its first image, else the image itself. */
export const stopId = (s: Stop) => (s.index === 0 ? s.tile.id : s.shown.id)

/** The distance from the top of the page to an element's own place, whatever is being animated over it. */
export function pageTop(el: HTMLElement): number {
  let y = 0
  let node: HTMLElement | null = el
  while (node) {
    y += node.offsetTop
    node = node.offsetParent as HTMLElement | null
  }
  return y
}
