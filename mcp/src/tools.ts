import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import type { Item, Kind, World, Notebook } from '../../web/src/lib/types'
import { KIND_LABEL, LABEL_WEB_DESIGN } from '../../web/src/lib/types'
import { itemToClaudeMarkdown, itemsToClaudeMarkdown } from '../../web/src/lib/shared/claude-md'
import { loadOwnerConfig } from '../../web/src/lib/shared/owner-file'
import type { OwnerConfig } from '../../web/src/lib/shared/owner'

export interface VaultConfig {
  vaultUrl: string
  helperToken: string
}

const MAX_ITEMS = 40

export function parseEnvFile(filePath: string): Record<string, string> {
  if (!fs.existsSync(filePath)) return {}
  // Strip a UTF-8 BOM (PowerShell 5.1 redirects can write one).
  const raw = fs.readFileSync(filePath, 'utf8')
  const content = raw.charCodeAt(0) === 0xfeff ? raw.slice(1) : raw
  const result: Record<string, string> = {}
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim()
    if (!line || line.startsWith('#')) continue
    const eqIndex = line.indexOf('=')
    if (eqIndex === -1) continue
    const key = line.slice(0, eqIndex).trim().replace(/^export\s+/, '')
    let val = line.slice(eqIndex + 1).trim()
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1)
    }
    result[key] = val
  }
  return result
}

export function loadVaultConfig(
  envOverrides?: Record<string, string | undefined>,
  envFilePath?: string,
): VaultConfig {
  const __dirname = path.dirname(fileURLToPath(import.meta.url))
  const defaultEnvPath = path.resolve(__dirname, '../../helper/.env')
  const fileVars = parseEnvFile(envFilePath ?? defaultEnvPath)
  const env = envOverrides ?? process.env

  const rawUrl = env.VAULT_URL || fileVars.VAULT_URL || 'http://localhost:3000'
  const vaultUrl = rawUrl.replace(/\/+$/, '')
  const helperToken = env.VAULT_HELPER_TOKEN || fileVars.VAULT_HELPER_TOKEN || ''

  return { vaultUrl, helperToken }
}

async function vaultRequest<T>(
  endpoint: string,
  config: VaultConfig,
  fetchFn: typeof fetch = fetch,
  init?: RequestInit,
): Promise<T> {
  if (!config.helperToken) {
    throw new Error('VAULT_HELPER_TOKEN is not set (looked in the environment and helper/.env)')
  }
  const url = `${config.vaultUrl}${endpoint}`
  const headers: Record<string, string> = {
    Authorization: `Bearer ${config.helperToken}`,
    ...(init?.headers as Record<string, string> | undefined),
  }

  // Never follow redirects: the bearer token must only ever go to VAULT_URL.
  const res = await fetchFn(url, {
    ...init,
    headers,
    redirect: 'error',
  })

  if (res.status === 401 || res.status === 403) {
    throw new Error('The vault rejected the helper token')
  }

  if (!res.ok) {
    let detail = `HTTP ${res.status}`
    try {
      const errBody = (await res.json()) as { error?: string }
      if (errBody?.error) detail = errBody.error
    } catch {
      // ignore non-JSON body
    }
    throw new Error(`Vault API error: ${detail}`)
  }

  return (await res.json()) as T
}

function formatCappedItems(heading: string, items: Item[], siteUrl: string): string {
  const shown = items.slice(0, MAX_ITEMS)
  let md = itemsToClaudeMarkdown(heading, shown, siteUrl, undefined, loadOwnerConfig().vaultName)
  if (items.length > MAX_ITEMS) {
    const remaining = items.length - MAX_ITEMS
    md += `\n_${remaining} or more available (showing the first ${MAX_ITEMS}). Narrow your query to see more._\n`
  }
  return md
}

function absoluteUrl(url: string | undefined | null, siteUrl: string): string {
  if (!url) return ''
  return url.startsWith('http') ? url : `${siteUrl}${url}`
}

export async function searchVault(
  args: { query: string; world?: World; kind?: Kind; label?: string },
  config: VaultConfig = loadVaultConfig(),
  fetchFn: typeof fetch = fetch,
): Promise<string> {
  const params = new URLSearchParams()
  params.set('q', args.query)
  if (args.world) params.set('world', args.world)
  if (args.kind) params.set('kind', args.kind)
  if (args.label) params.set('label', args.label)
  params.set('limit', '100')

  const data = await vaultRequest<{ items: Item[] }>(
    `/api/helper/items?${params.toString()}`,
    config,
    fetchFn,
  )

  const heading = `Search results for "${args.query}"`
  return formatCappedItems(heading, data.items, config.vaultUrl)
}

export async function listVault(
  args: { world: World; kind: Kind; label?: string },
  config: VaultConfig = loadVaultConfig(),
  fetchFn: typeof fetch = fetch,
): Promise<string> {
  const params = new URLSearchParams()
  params.set('world', args.world)
  params.set('kind', args.kind)
  if (args.label) params.set('label', args.label)
  params.set('limit', '100')

  const data = await vaultRequest<{ items: Item[] }>(
    `/api/helper/items?${params.toString()}`,
    config,
    fetchFn,
  )

  const worldLabel = args.world === 'mine' ? 'Mine' : 'Saved'
  const kindLabel = KIND_LABEL[args.kind].many
  const heading = `${worldLabel} › ${kindLabel}`
  return formatCappedItems(heading, data.items, config.vaultUrl)
}

export async function getVaultItem(
  args: { id: string },
  config: VaultConfig = loadVaultConfig(),
  fetchFn: typeof fetch = fetch,
): Promise<string> {
  const data = await vaultRequest<{ item: Item }>(
    `/api/helper/items/${encodeURIComponent(args.id)}`,
    config,
    fetchFn,
  )

  let md = itemToClaudeMarkdown(data.item, config.vaultUrl)
  if (data.item.meta.screenshot_mobile_url) {
    md += `- Mobile screenshot: ${absoluteUrl(data.item.meta.screenshot_mobile_url, config.vaultUrl)}\n`
  }
  if (data.item.body_md) {
    md += `\n${data.item.body_md.trim()}\n`
  }
  return md
}

export async function designReferences(
  args: { query?: string },
  config: VaultConfig = loadVaultConfig(),
  fetchFn: typeof fetch = fetch,
  owner: OwnerConfig = loadOwnerConfig(),
): Promise<string> {
  const makeParams = (kind: 'website' | 'image' | 'video') => {
    const p = new URLSearchParams()
    p.set('world', 'saved')
    p.set('kind', kind)
    if (args.query) p.set('q', args.query)
    if (kind === 'image') p.set('include_members', '1')
    p.set('limit', '100')
    return p.toString()
  }

  const [websitesRes, imagesRes, videosRes] = await Promise.all([
    vaultRequest<{ items: Item[] }>(
      `/api/helper/items?${makeParams('website')}`,
      config,
      fetchFn,
    ),
    vaultRequest<{ items: Item[] }>(
      `/api/helper/items?${makeParams('image')}`,
      config,
      fetchFn,
    ),
    vaultRequest<{ items: Item[] }>(`/api/helper/items?${makeParams('video')}`, config, fetchFn),
  ])

  // Every saved website counts; the ones labelled Web design come first.
  const isDesign = (item: Item) => item.labels?.some(label => label.toLowerCase() === LABEL_WEB_DESIGN.toLowerCase()) ?? false
  const websites = [...websitesRes.items.filter(isDesign), ...websitesRes.items.filter(item => !isDesign(item))]
  const images = imagesRes.items.filter(item => !item.meta.group_id)
  // Alternate kinds so each appears in the first 40.
  const combined: Item[] = []
  for (let i = 0; i < Math.max(websites.length, images.length, videosRes.items.length); i++) {
    if (websites[i]) combined.push(websites[i])
    if (images[i]) combined.push(images[i])
    if (videosRes.items[i]) combined.push(videosRes.items[i])
  }
  const shown = combined.slice(0, MAX_ITEMS)
  const heading = args.query
    ? `Design references matching "${args.query}"`
    : 'Saved design references (websites, images & videos)'

  const intro = `## ${heading}\n\nFrom ${owner.vaultName} (${shown.length} item${shown.length === 1 ? '' : 's'}). Use these as references or tools.\n\n`
  const memberCache = new Map<string, Promise<Item | null>>(imagesRes.items.map(item => [item.id, Promise.resolve(item)]))
  const member = (id: string): Promise<Item | null> => {
    if (!memberCache.has(id)) memberCache.set(id, vaultRequest<{ item: Item }>(`/api/helper/items/${encodeURIComponent(id)}`, config, fetchFn).then(data => data.item).catch(() => null))
    return memberCache.get(id)!
  }
  const sections = await Promise.all(shown.map(async (item) => {
    let section = itemToClaudeMarkdown(item, config.vaultUrl)
    if (item.meta.screenshot_mobile_url) {
      section += `- Mobile screenshot: ${absoluteUrl(item.meta.screenshot_mobile_url, config.vaultUrl)}\n`
    }
    if (item.meta.member_ids?.length) {
      const members = await Promise.all(item.meta.member_ids.map(member))
      section += members.map((image, i) => image?.cover_url ? `- Group image ${i + 1}: ${absoluteUrl(image.cover_url, config.vaultUrl)}\n` : '').join('')
    }
    return section
  }))

  let md = intro + sections.join('\n')
  if (combined.length > MAX_ITEMS) {
    const remaining = combined.length - MAX_ITEMS
    md += `\n_${remaining} or more available (showing the first ${MAX_ITEMS}). Narrow your query to see more._\n`
  }
  return md
}

export async function readNotebook(
  _args: Record<string, never> = {},
  config: VaultConfig = loadVaultConfig(),
  fetchFn: typeof fetch = fetch,
): Promise<Pick<Notebook, 'body_md' | 'updated_at'>> {
  const { notebook } = await vaultRequest<{ notebook: Notebook }>('/api/helper/notebook', config, fetchFn)
  return { body_md: notebook.body_md, updated_at: notebook.updated_at }
}

export async function addToVault(
  args: { url: string; note?: string },
  config: VaultConfig = loadVaultConfig(),
  fetchFn: typeof fetch = fetch,
): Promise<string> {
  const text = args.note ? `${args.url} ${args.note.trim()}` : args.url
  await vaultRequest<{ message: unknown; agentMessage: unknown; job: unknown }>(
    '/api/helper/chat',
    config,
    fetchFn,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ text }),
    },
  )

  return 'Queued; the helper will file it shortly'
}
