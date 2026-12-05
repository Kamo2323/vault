// Item fields come from the web (a README, a page's metadata, a model's
// summary of a link), so anything that becomes a link, an image or a style
// goes through one of these first. Failing a check means "don't render it".

import type { Item } from '@/lib/types'
import { hostOf } from './format'
import { OWNER } from '@/lib/shared/owner-client'

/** The url when it is plain http(s); otherwise null. */
export function safeHttpUrl(url: string | null | undefined): string | null {
  if (!url || /[\s\\\x00-\x1f\x7f]/.test(url)) return null
  try {
    const u = new URL(url)
    return u.protocol === 'http:' || u.protocol === 'https:' ? u.href : null
  } catch {
    return null
  }
}

/** An image the page may load: http(s), or a file served by the vault itself (/api/files/, /seed/). */
export function safeImageSrc(src: string | null | undefined): string | null {
  if (!src) return null
  if (src.startsWith('/api/files/') || src.startsWith('/seed/')) {
    // no backslashes, control characters or parent segments in a local path
    return /[\\\x00-\x1f\x7f]/.test(src) || src.split('/').includes('..') ? null : src
  }
  return safeHttpUrl(src)
}

const HEX = /^#[0-9a-fA-F]{3,8}$/

/** Palette entries that are real hex colours; anything else is dropped. */
export function hexColors(colors: string[] | undefined | null): string[] {
  return (colors ?? []).filter((c) => typeof c === 'string' && HEX.test(c))
}

/**
 * What "Copy install prompt" puts on the clipboard. The prompt itself was
 * written from a web page, so it travels with a plain line saying where from.
 */
export function installPromptForCopy(prompt: string, item: Pick<Item, 'source_url' | 'meta'>): string {
  return `${installProvenance(item)}\n\n${prompt}`
}

export function installProvenance(item: Pick<Item, 'source_url' | 'meta'>): string {
  const from = safeHttpUrl(item.source_url) ?? safeHttpUrl(item.meta.github?.url) ?? 'a link saved in the vault'
  return `(From ${OWNER.vaultName}. Written from ${from}; check it before running anything.)`
}

/** An imported item's credit line ("From Ana's Vault" and its address), or null when it is missing or unsafe. */
export function creditOf(meta: Pick<Item, 'meta'>['meta'] | null | undefined): { label: string; url: string } | null {
  const c = meta?.credit as unknown
  if (!c || typeof c !== 'object') return null
  const { label, url } = c as Record<string, unknown>
  if (typeof label !== 'string' || !label.trim() || typeof url !== 'string') return null
  const safe = safeHttpUrl(url)
  return safe ? { label: label.trim().slice(0, 120), url: safe } : null
}

/** The host the install prompt was written from, for its label. */
export function installSourceHost(item: Pick<Item, 'source_url' | 'meta'>): string {
  return hostOf(safeHttpUrl(item.source_url) ?? safeHttpUrl(item.meta.github?.url)) || 'a saved link'
}
