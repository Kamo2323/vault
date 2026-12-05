// Everything the Home page shows, read once per request and worked out here so
// the components only lay it out. Server only.
//
// Counts come from getCounts() (the same numbers as the nav). The rest is
// derived from one light read of the saved items (no write-ups), so the hero
// line, the fortnight of bars, the kind tiles and the stats row all agree.

import { getDb } from '@/lib/server/db'
import { getCounts, listItems, listLabels, rowToItem } from '@/lib/server/items'
import { getNotebook } from '@/lib/server/notebook'
import { helperStatus } from '@/lib/server/chat'
import { KIND_LABEL, MINE_KINDS, SAVED_KINDS, type Counts, type Item, type Kind } from '@/lib/types'
import { notebookPreview, sourceLabel, timeAgo } from '@/components/items/format'
import { hexColors, safeImageSrc } from '@/components/items/safe'
import { OWNER, TIME_ZONE, enabledKinds, sectionEnabled } from '@/lib/shared/owner-client'

const TZ = TIME_ZONE
/** How many days the Saved tile's bars cover, ending today. */
const FORTNIGHT = 14
/** The helper scans and syncs on this interval (PRODUCT.md). */
export const SYNC_MINUTES = 10

export type MineKind = 'skill' | 'repo' | 'mcp'

export type Thumb = {
  id: string
  title: string
  kind: Kind
  /** A checked image address, or null for a generated cover. */
  src: string | null
  /** Taller than wide (a full-page screenshot): show its top. */
  tall: boolean
  /** What a generated cover says: the item's one line, or its title. */
  text: string
}

export type Entry = {
  id: string
  title: string
  /** The item's one line. */
  line: string
  /** "GitHub · Today" */
  meta: string
}

export type HomeData = {
  /** "Good evening" */
  greeting: string
  counts: Counts
  savedTotal: number
  /** Saved today (in the vault's time zone). */
  today: number
  /** "3 days ago": when the newest thing was saved. Null when nothing is saved. */
  lastSaved: string | null
  /** Saves per day over the last fortnight, oldest first; the last is today. */
  days: number[]
  recent: (Thumb & { meta: string })[]
  /** The kinds that hold something, in the Saved order, each with its newest few. */
  kinds: { kind: Kind; count: number; newest: Entry[] }[]
  emptyKinds: Kind[]
  images: { thumbs: Thumb[]; labels: { label: string; count: number }[] }
  notebook: { words: number; preview: string | null; edited: string | null }
  /** Hex colours kept in the palettes of saved websites and images. */
  colours: number
  /** The enabled Mine kinds only (config.kinds). */
  mine: { kind: MineKind; count: number; names: { id: string; title: string }[] }[]
  /** Whether the notebook shows on Home (config.kinds has "notebook"). */
  notebookOn: boolean
  /** Whether the helper imports this computer's skills, repos and MCP servers (config.importMine). */
  importMine: boolean
  helper: { online: boolean; seen: string | null }
  repos: { id: string; title: string; line: string; updated: string; stack: string[]; path: string | null }[]
}

const parts = (d: Date, options: Intl.DateTimeFormatOptions) =>
  Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: TZ, ...options }).formatToParts(d).map((p) => [p.type, p.value]))

/** "2026-11-13" in the vault's time zone. */
function dayKey(d: Date): string {
  const p = parts(d, { year: 'numeric', month: '2-digit', day: '2-digit' })
  return `${p.year}-${p.month}-${p.day}`
}

function shiftDay(key: string, by: number): string {
  const [y, m, d] = key.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d + by)).toISOString().slice(0, 10)
}

function greetingAt(now: Date): string {
  const hour = Number(parts(now, { hour: 'numeric', hour12: false }).hour) % 24
  if (hour < 5) return 'Up late'
  if (hour < 12) return 'Good morning'
  if (hour < 18) return 'Good afternoon'
  return 'Good evening'
}

/** "Today, 09:41", "Yesterday", "12 Nov", "12 Nov 2025". */
function when(iso: string, now: Date, withTime = false): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  const today = dayKey(now)
  const key = dayKey(d)
  if (key === today) {
    if (!withTime) return 'Today'
    const p = parts(d, { hour: '2-digit', minute: '2-digit', hour12: false })
    return `Today, ${p.hour}:${p.minute}`
  }
  if (key === shiftDay(today, -1)) return 'Yesterday'
  const p = parts(d, { day: 'numeric', month: 'short', year: 'numeric' })
  return key.slice(0, 4) === today.slice(0, 4) ? `${p.day} ${p.month}` : `${p.day} ${p.month} ${p.year}`
}

const isSet = (item: Item) => Array.isArray(item.meta.member_ids)
const inSet = (item: Item) => typeof item.meta.group_id === 'string'

function thumbOf(item: Item, byId: Map<string, Item>): Thumb {
  let src = safeImageSrc(item.cover_url)
  // A set stands for its images: borrow the first one's picture
  if (!src && isSet(item)) src = safeImageSrc(byId.get(item.meta.member_ids![0])?.cover_url)
  const { width, height } = item.meta
  return { id: item.id, title: item.title, kind: item.kind, src, tall: !!width && !!height && height / width > 1.15, text: item.tagline || item.title }
}

export async function loadHome(now = new Date()): Promise<HomeData> {
  const db = await getDb()
  const [counts, savedRows, mineRows, repos, imageLabels, notebook, helper] = await Promise.all([
    getCounts(),
    // Every saved item, newest first, without its write-up
    db.query(
      `SELECT id, world, kind, title, tagline, cover_url, cover_alt, source_url, source_platform, labels, meta, created_at, updated_at
       FROM items WHERE world = 'saved' AND graduated_to IS NULL
       ORDER BY created_at DESC LIMIT 5000`,
    ),
    // The three newest names in each kind of Mine: the ordering of kindNames() in app/_lib/covers.ts, with the id
    db.query<{ id: string; kind: Kind; title: string }>(
      `SELECT id, kind, title FROM (
         SELECT id, kind, title, row_number() OVER (
           PARTITION BY kind
           ORDER BY (meta->>'group' ILIKE 'your skills%') DESC NULLS LAST,
                    COALESCE(meta->>'last_commit_at', to_char(updated_at, 'YYYY-MM-DD"T"HH24:MI:SS')) DESC,
                    created_at DESC
         ) AS n
         FROM items WHERE world = 'mine' AND graduated_to IS NULL
       ) t WHERE n <= 3 ORDER BY kind, n`,
    ),
    listItems({ world: 'mine', kind: 'repo', limit: 2 }),
    listLabels('saved', 'image'),
    getNotebook(),
    helperStatus(),
  ])

  // Only the kinds ticked in vault.config.json show on Home; the rest stay in the database, unlisted
  const savedKinds = enabledKinds(SAVED_KINDS)
  const mineKinds = enabledKinds(MINE_KINDS)
  const saved = savedRows.map(rowToItem).filter((item) => savedKinds.includes(item.kind))
  const byId = new Map(saved.map((item) => [item.id, item]))
  // What the lists show: a set as one card, its images folded into it
  const listed = saved.filter((item) => !inSet(item))
  // What the counts count: every image, and not the card that stands for a set
  const counted = saved.filter((item) => !isSet(item))

  const todayKey = dayKey(now)
  const perDay = new Map<string, number>()
  for (const item of counted) {
    const key = dayKey(new Date(item.created_at))
    perDay.set(key, (perDay.get(key) ?? 0) + 1)
  }
  const days = Array.from({ length: FORTNIGHT }, (_, i) => perDay.get(shiftDay(todayKey, i - (FORTNIGHT - 1))) ?? 0)

  const savedTotal = savedKinds.reduce((n, kind) => n + counts.saved[kind], 0)
  const preview = notebookPreview(notebook.body_md, 4)
  // The page usually opens with its own title: the first line that says something else is the one worth showing
  const peek = preview.names.find((line) => !/^notebook$/i.test(line)) ?? null

  return {
    greeting: greetingAt(now),
    counts,
    savedTotal,
    today: days[FORTNIGHT - 1],
    lastSaved: saved[0] ? timeAgo(saved[0].created_at, now.getTime()) : null,
    days,
    recent: listed.slice(0, 5).map((item) => ({
      ...thumbOf(item, byId),
      meta: `${isSet(item) ? 'Image set' : (item.labels[0] ?? KIND_LABEL[item.kind].one)} · ${when(item.created_at, now, true)}`,
    })),
    kinds: savedKinds.filter((kind) => counts.saved[kind] > 0).map((kind) => ({
      kind,
      count: counts.saved[kind],
      newest: listed
        .filter((item) => item.kind === kind)
        .slice(0, 4)
        .map((item) => ({
          id: item.id,
          title: item.title,
          line: item.tagline,
          meta: [sourceLabel(item), when(item.created_at, now)].filter(Boolean).join(' · '),
        })),
    })),
    emptyKinds: savedKinds.filter((kind) => counts.saved[kind] === 0),
    images: {
      thumbs: counted
        .filter((item) => item.kind === 'image')
        .map((item) => thumbOf(item, byId))
        .filter((thumb) => thumb.src)
        .slice(0, 6),
      labels: savedKinds.includes('image') ? imageLabels.slice(0, 3) : [],
    },
    notebook: {
      words: preview.words,
      preview: peek,
      edited: preview.words > 0 ? timeAgo(notebook.updated_at, now.getTime()) : null,
    },
    colours: counted.reduce((n, item) => n + hexColors(item.meta.palette).length, 0),
    notebookOn: sectionEnabled('notebook'),
    importMine: OWNER.importMine,
    mine: mineKinds.map((kind) => ({
      kind: kind as MineKind,
      count: counts.mine[kind as MineKind],
      names: mineRows.filter((row) => row.kind === kind).map((row) => ({ id: String(row.id), title: String(row.title) })),
    })),
    helper: { online: helper.online, seen: helper.last_seen_at ? timeAgo(helper.last_seen_at, now.getTime()) : null },
    repos: (mineKinds.includes('repo') ? repos : []).map((item) => ({
      id: item.id,
      title: item.title,
      line: item.tagline || item.description,
      updated: timeAgo(item.meta.last_commit_at ?? item.updated_at, now.getTime()),
      stack: (item.meta.stack ?? []).slice(0, 5),
      path: item.meta.local_path ?? item.meta.github?.full_name ?? null,
    })),
  }
}
