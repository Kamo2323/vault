// Imports a starter catalog (links and write-ups exported from another vault) into this vault's Saved.
//   npm --prefix helper run catalog -- [--file catalog/maximilian.json] [--dry-run]
// For each entry: skip kinds that vault.config.json turns off, skip anything already in the vault,
// skip dead links, then take a fresh screenshot (websites) or download the image (images) on this
// computer and file the item with a credit line. Image addresses in the file are never reused:
// they point at the original owner's storage. Re-running files nothing new.
import { existsSync } from 'node:fs'
import { mkdir, readFile, rm } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { chromium } from 'playwright-core'
import { VaultApi } from '../api'
import { settings } from '../config'
import type { Item, ItemMeta, Kind, NewItem } from '../contracts'
import { detectPlatform, githubFullName, matchKeysFor } from '../contracts'
import { fetchPublic } from '../network'
import { childEnv } from '../process'
import { imageType } from '../pages/covers'
import { sanitizeItem } from '../validate'
import { captureWebsite } from '../jobs/website'
import { downloadImage } from '../jobs/image'
import { safeError } from '../jobs/add'
import { KINDS, KIND_LABEL } from '../../../web/src/lib/types'
import { loadOwnerConfig } from '../../../web/src/lib/shared/owner-file'

export const DEFAULT_CREDIT = { label: "From Maximilian's Vault", url: 'https://x.com/SnooptyX' }
const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..')

export type Outcome = 'imported' | 'exists' | 'dead' | 'no-link' | 'kind-off' | 'failed'
/** set: the title of the image set this image belongs to; images that share one become a group. */
export interface CatalogEntry { item: NewItem; url: string; set?: string }

const str = (value: unknown, max: number) => typeof value === 'string' ? value.trim().slice(0, max) : ''
const strings = (value: unknown): string[] => {
  // Arrays may arrive as JSON text or as Postgres array text ({a,b}) from a raw table export.
  if (typeof value === 'string') { const text = value; try { value = JSON.parse(text) } catch { value = text.replace(/^\{|\}$/g, '').split(',') } }
  return Array.isArray(value) ? value.filter((x): x is string => typeof x === 'string' && !!x.trim()).map(x => x.trim().replace(/^"|"$/g, '')) : []
}
const record = (value: unknown): Record<string, unknown> => {
  if (typeof value === 'string') { try { value = JSON.parse(value) } catch { return {} } }
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {}
}

/** The entries of a catalog file: { version, label, counts, items: [...] } as the starter export writes it, or a bare array. */
export function catalogRows(raw: unknown): unknown[] {
  if (Array.isArray(raw)) return raw
  const o = record(raw)
  for (const key of ['items', 'data', 'rows']) if (Array.isArray(o[key])) return o[key] as unknown[]
  throw new Error('The catalog file must be a JSON array of items or an object with an "items" array.')
}

/** The credit line: the file's own { credit: { label, url } } when it has one, else the default. */
export function catalogCredit(raw: unknown): { label: string; url: string } {
  const c = record(record(raw).credit)
  const label = str(c.label, 200), url = str(c.url, 2000)
  return label && /^https:\/\//.test(url) ? { label, url } : DEFAULT_CREDIT
}

export type RowResult = { entry: CatalogEntry } | { skip: 'no-link'; kind: Kind } | { skip: 'unusable' }

/**
 * One catalog row to a NewItem. The starter export's fields are summary (the tagline),
 * writeup (the description), body_md, palette, fonts, layout_notes, labels and set; rows
 * shaped like this repo's Item (tagline, description, meta.palette, ...) work too.
 * Keeps the write-up, labels, tags, palette, fonts and layout notes. Drops ids, timestamps,
 * notes, every image or file address from the original vault, and machine-specific fields.
 * A row with no public http(s) link is "no-link"; one without a known kind or a title is "unusable".
 */
export function readRow(row: unknown, credit = DEFAULT_CREDIT): RowResult {
  const r = record(row)
  const kind = str(r.kind, 20) as Kind
  const title = str(r.title, 500)
  if (!KINDS.includes(kind) || !title || r.graduated_to || r.graduatedTo) return { skip: 'unusable' }
  let url: string
  try {
    const u = new URL(str(r.source_url ?? r.sourceUrl ?? r.url ?? r.link, 4000))
    if (!['http:', 'https:'].includes(u.protocol) || u.username || u.password) return { skip: 'no-link', kind }
    url = u.href
  } catch { return { skip: 'no-link', kind } }
  const m = record(r.meta)
  const palette = strings(r.palette ?? m.palette), fonts = strings(r.fonts ?? m.fonts)
  const layout = str(r.layout_notes ?? m.layout_notes, 1500)
  const fullName = githubFullName(url)
  const gh = record(m.github)
  const meta: ItemMeta = {
    credit,
    ...(palette.length ? { palette } : {}),
    ...(fonts.length ? { fonts } : {}),
    ...(layout ? { layout_notes: layout } : {}),
    ...(str(m.transcript_summary, 2000) ? { transcript_summary: str(m.transcript_summary, 2000) } : {}),
    ...(str(m.creator, 200) ? { creator: str(m.creator, 200) } : {}),
    ...(str(m.install_prompt, 600) ? { install_prompt: str(m.install_prompt, 600) } : {}),
    ...(fullName ? { github: { full_name: fullName, url: `https://github.com/${fullName}`, ...(typeof gh.language === 'string' ? { language: gh.language } : {}) } } : {}),
  }
  const item = sanitizeItem<NewItem>({
    kind, title,
    tagline: str(r.summary ?? r.tagline, 300),
    description: str(r.writeup ?? r.description, 2000),
    body_md: str(r.body_md ?? r.bodyMd ?? r.body, 40_000),
    source_url: url,
    source_platform: detectPlatform(url),
    // Repos keep GitHub's public social card, as filed jobs do; every other cover comes from this computer.
    cover_url: fullName ? `https://opengraph.githubassets.com/1/${fullName}` : null,
    cover_alt: title,
    tags: strings(r.tags).slice(0, 12),
    // "Starter" only picked the item for the export; it means nothing in someone else's vault.
    labels: strings(r.labels).filter(l => l.toLowerCase() !== 'starter'),
    match_keys: matchKeysFor({ source_url: url }),
    meta,
  })
  const set = kind === 'image' ? str(r.set, 300) : ''
  return { entry: { item, url, ...(set ? { set } : {}) } }
}

/** Alive = 2xx/3xx after redirects. Sites that refuse bots (401/403/429) count as alive. */
export async function linkAlive(url: string, fetcher: typeof fetchPublic = fetchPublic): Promise<boolean> {
  try {
    const response = await fetcher(url, { method: 'GET', signal: AbortSignal.timeout(20_000) })
    await response.body?.cancel().catch(() => {})
    return response.status < 400 || [401, 403, 429].includes(response.status)
  } catch { return false }
}

async function chromeAvailable(): Promise<boolean> {
  try { const browser = await chromium.launch({ channel: 'chrome', headless: true, env: childEnv(), timeout: 30_000 }); await browser.close(); return true }
  catch { return false }
}

function parseArgs(argv: string[]) {
  const args = argv.filter(x => x !== '--')
  const flag = (name: string) => args.includes(name)
  const fileAt = args.findIndex(x => x === '--file' || x.startsWith('--file='))
  const file = fileAt === -1 ? undefined : args[fileAt].includes('=') ? args[fileAt].split('=').slice(1).join('=') : args[fileAt + 1]
  if (fileAt !== -1 && !file) throw new Error('Usage: npm run catalog -- [--file <catalog.json>] [--dry-run] [--no-screenshots]')
  return { file, dryRun: flag('--dry-run'), noScreenshots: flag('--no-screenshots') }
}

function defaultCatalog(): string {
  const own = path.join(repoRoot, 'catalog', 'maximilian.json')
  return existsSync(own) ? own : path.join(repoRoot, 'catalog', 'sample.json')
}

export async function main(argv = process.argv.slice(2)) {
  const opts = parseArgs(argv)
  // npm --prefix runs this inside helper/; INIT_CWD is the folder the command was typed in.
  const cwd = process.env.INIT_CWD ?? process.cwd()
  const file = opts.file ? path.resolve(cwd, opts.file) : defaultCatalog()
  const raw: unknown = JSON.parse((await readFile(file, 'utf8')).replace(/^﻿/, ''))
  const owner = loadOwnerConfig()
  const credit = catalogCredit(raw)
  const rows = catalogRows(raw)
  const api = new VaultApi()
  console.log(`Catalog: ${path.relative(cwd, file) || file} (${rows.length} entries)`)
  console.log(`Vault: ${settings.url}${opts.dryRun ? ' (dry run: nothing is uploaded or saved)' : ''}`)

  const counts = new Map<Kind | 'invalid', Record<Outcome, number>>()
  const tally = (kind: Kind | 'invalid', outcome: Outcome) => {
    const row = counts.get(kind) ?? { imported: 0, exists: 0, dead: 0, 'no-link': 0, 'kind-off': 0, failed: 0 }
    row[outcome]++; counts.set(kind, row)
  }
  const workDir = path.join(settings.workDir, `catalog-${Date.now()}`)
  let screenshots = !opts.noScreenshots && !opts.dryRun
  if (screenshots && rows.some(r => record(r).kind === 'website' && owner.kinds.includes('website'))) {
    screenshots = await chromeAvailable()
    if (!screenshots) console.log('Chrome was not found: websites are imported without screenshots.')
  }
  const seen = new Set<string>()
  const sets = new Map<string, string[]>()
  try {
    for (const [index, row] of rows.entries()) {
      const read = readRow(row, credit)
      const label = `[${index + 1}/${rows.length}]`
      if ('skip' in read && read.skip === 'unusable') { tally('invalid', 'failed'); console.log(`${label} skipped: not a usable entry (needs a known kind and a title)`); continue }
      if ('skip' in read) { tally(read.kind, 'no-link'); console.log(`${label} ${KIND_LABEL[read.kind].one} "${str(record(row).title, 200)}": skipped, it has no link`); continue }
      const { item, url, set } = read.entry
      const remember = (id: string | undefined) => { if (set && id) sets.set(set, [...(sets.get(set) ?? []), id]) }
      const name = `${KIND_LABEL[item.kind].one} "${item.title}"`
      if (!owner.kinds.includes(item.kind)) { tally(item.kind, 'kind-off'); console.log(`${label} ${name}: skipped, ${KIND_LABEL[item.kind].many} are turned off`); continue }
      const keys = item.match_keys ?? []
      if (keys.some(k => seen.has(k))) { tally(item.kind, 'exists'); console.log(`${label} ${name}: skipped, listed twice in the file`); continue }
      keys.forEach(k => seen.add(k))
      const existing = settings.token || !opts.dryRun ? (await api.post<{ items: Item[] }>('/match', { keys })).items : []
      if (existing.length) { remember(existing[0].graduated_to ?? existing[0].id); tally(item.kind, 'exists'); console.log(`${label} ${name}: already in the vault`); continue }
      if (!(await linkAlive(url))) { tally(item.kind, 'dead'); console.log(`${label} ${name}: skipped, dead link ${url}`); continue }
      if (opts.dryRun) { tally(item.kind, 'imported'); console.log(`${label} ${name}: would import`); continue }
      const dir = path.join(workDir, String(index))
      try {
        if (item.kind === 'website' && screenshots) {
          try {
            const shot = await captureWebsite(url, dir, { timeoutMs: 90_000 })
            item.cover_url = await api.upload(await readFile(shot.desktop), path.basename(shot.desktop), imageType(shot.desktop))
            item.meta = { ...item.meta, screenshot_mobile_url: await api.upload(await readFile(shot.mobile), path.basename(shot.mobile), imageType(shot.mobile)), width: 1440, height: 900,
              palette: item.meta?.palette?.length ? item.meta.palette : shot.palette, fonts: item.meta?.fonts?.length ? item.meta.fonts : shot.fonts }
          } catch { console.log(`${label} ${name}: no screenshot (the site blocked it or timed out), importing without one`) }
        }
        if (item.kind === 'image') {
          const image = await downloadImage(url, dir).catch(() => null)
          if (!image) { tally(item.kind, 'failed'); console.log(`${label} ${name}: skipped, could not load the image`); continue }
          item.cover_url = await api.upload(image.bytes, path.basename(image.file), image.contentType)
          item.meta = { ...item.meta, width: image.width, height: image.height }
        }
        const { results } = await api.post<{ results: { status: 'created' | 'exists'; id: string }[] }>('/import', { items: [sanitizeItem(item)] })
        const status = results[0]?.status === 'created' ? 'imported' : 'exists'
        remember(results[0]?.id)
        tally(item.kind, status)
        console.log(`${label} ${name}: ${status === 'imported' ? 'imported' : 'already in the vault'}`)
      } catch (error) {
        tally(item.kind, 'failed'); console.log(`${label} ${name}: failed, ${safeError(error)}`)
      } finally { await rm(dir, { recursive: true, force: true }).catch(() => {}) }
    }
  } finally { await rm(workDir, { recursive: true, force: true }).catch(() => {}) }

  // Images that share a set become one image group. The server joins an existing group, or makes one from two or more.
  if (!opts.dryRun && sets.size) {
    const groups = [...sets].map(([title, item_ids]) => ({ title, item_ids: [...new Set(item_ids)] }))
    try {
      const { groups: done } = await api.post<{ groups: { title: string; status: string; size: number }[] }>('/import', { groups })
      for (const g of done) console.log(`Image set "${g.title}": ${g.status === 'unchanged' ? 'no change' : `${g.status}, ${g.size} images`}`)
    } catch (error) { console.log(`Could not group image sets: ${safeError(error)}`) }
  }

  const header = ['Kind', opts.dryRun ? 'Would import' : 'Imported', 'Exists', 'Dead link', 'No link', 'Kind off', 'Failed']
  const table = [...counts].map(([kind, c]) => [kind === 'invalid' ? 'Unusable' : KIND_LABEL[kind].many, c.imported, c.exists, c.dead, c['no-link'], c['kind-off'], c.failed].map(String))
  const total = (i: number) => String(table.reduce((sum, row) => sum + Number(row[i]), 0))
  table.push(['Total', ...header.slice(1).map((_, i) => total(i + 1))])
  const widths = header.map((h, i) => Math.max(h.length, ...table.map(r => r[i].length)))
  console.log('\n' + [header, ...table].map(r => r.map((cell, i) => i ? cell.padStart(widths[i]) : cell.padEnd(widths[i])).join('  ')).join('\n'))
  return counts
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch(error => { console.error(safeError(error)); process.exitCode = 1 })
}
