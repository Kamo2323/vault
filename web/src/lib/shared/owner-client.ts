// The owner config as the web app sees it. next.config.ts reads
// vault.config.json at build/dev start and inlines it as
// NEXT_PUBLIC_VAULT_CONFIG, so server and client code read the same values.
// Change the file, then restart (dev) or rebuild (production).
import { normalizeOwner, type OwnerConfig, type VaultSection } from './owner'
import type { Kind } from '../types'

function read(): OwnerConfig {
  try { return normalizeOwner(JSON.parse(process.env.NEXT_PUBLIC_VAULT_CONFIG || '{}')) } catch { return normalizeOwner({}) }
}

export const OWNER: OwnerConfig = read()

/** The configured zone, or undefined for the runtime's own zone (the browser's on the client). */
export const TIME_ZONE: string | undefined = OWNER.timeZone || undefined

export function sectionEnabled(section: VaultSection): boolean {
  return OWNER.kinds.includes(section)
}

export function enabledKinds<T extends Kind>(kinds: readonly T[]): T[] {
  return kinds.filter((k) => OWNER.kinds.includes(k))
}
