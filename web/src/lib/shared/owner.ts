// The owner config: who the vault belongs to and what it stores. One file,
// vault.config.json at the repo root, read by the web app (through
// next.config.ts), the helper and the MCP server. Hosted deploys without the
// file can set the same values as env vars (see ownerFromEnv).
import type { Kind } from '../types'

/** A kind of saved thing, or the notebook page. */
export type VaultSection = Kind | 'notebook'

export const ALL_SECTIONS: readonly VaultSection[] = ['skill', 'repo', 'mcp', 'website', 'image', 'video', 'reel', 'post', 'notebook']

export interface OwnerConfig {
  /** First name, used in the greeting and in prompts. Empty: no name. */
  ownerName: string
  /** Site name, e.g. "Ana's Vault". */
  vaultName: string
  /** IANA time zone, e.g. "America/New_York". Empty: the browser's (or machine's) own zone. */
  timeZone: string
  /** Enabled kinds plus "notebook". Unticked ones are hidden from the menu and Home. */
  kinds: VaultSection[]
  /** Whether the helper imports this machine's installed skills, repos and MCP servers into Mine. */
  importMine: boolean
  /**
   * Passkey sign-in. Off by default: the site then answers only on this computer
   * (localhost / 127.0.0.1) and has no sign-in page. Must be on before the vault goes online.
   */
  signIn: boolean
}

export const DEFAULT_OWNER: OwnerConfig = {
  ownerName: '',
  vaultName: 'My Vault',
  timeZone: '',
  kinds: [...ALL_SECTIONS],
  importMine: true,
  signIn: false,
}

function validZone(zone: unknown): string {
  if (typeof zone !== 'string' || !zone.trim()) return ''
  try { new Intl.DateTimeFormat('en-GB', { timeZone: zone.trim() }); return zone.trim() } catch { return '' }
}

/** Normalises any parsed JSON (or partial object) into a full OwnerConfig. */
export function normalizeOwner(raw: unknown): OwnerConfig {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const ownerName = typeof o.ownerName === 'string' ? o.ownerName.trim().slice(0, 60) : DEFAULT_OWNER.ownerName
  const vaultName = typeof o.vaultName === 'string' && o.vaultName.trim()
    ? o.vaultName.trim().slice(0, 80)
    : ownerName ? `${ownerName}'s Vault` : DEFAULT_OWNER.vaultName
  const kinds = Array.isArray(o.kinds)
    ? ALL_SECTIONS.filter((k) => (o.kinds as unknown[]).includes(k))
    : [...DEFAULT_OWNER.kinds]
  return {
    ownerName,
    vaultName,
    timeZone: validZone(o.timeZone),
    kinds,
    importMine: typeof o.importMine === 'boolean' ? o.importMine : DEFAULT_OWNER.importMine,
    signIn: typeof o.signIn === 'boolean' ? o.signIn : DEFAULT_OWNER.signIn,
  }
}

/** Env fallback for hosted deploys: VAULT_OWNER_NAME, VAULT_NAME, VAULT_TIME_ZONE, VAULT_KINDS (comma list), VAULT_IMPORT_MINE, VAULT_SIGN_IN. */
export function ownerFromEnv(env: Record<string, string | undefined>): Partial<OwnerConfig> {
  const out: Record<string, unknown> = {}
  if (env.VAULT_OWNER_NAME) out.ownerName = env.VAULT_OWNER_NAME
  if (env.VAULT_NAME) out.vaultName = env.VAULT_NAME
  if (env.VAULT_TIME_ZONE) out.timeZone = env.VAULT_TIME_ZONE
  if (env.VAULT_KINDS) out.kinds = env.VAULT_KINDS.split(',').map((s) => s.trim()).filter(Boolean)
  if (env.VAULT_IMPORT_MINE) out.importMine = !/^(0|false|no)$/i.test(env.VAULT_IMPORT_MINE)
  if (env.VAULT_SIGN_IN) out.signIn = /^(1|true|yes|on)$/i.test(env.VAULT_SIGN_IN)
  return out as Partial<OwnerConfig>
}

/** "Ana's Vault" style possessive for prompts: "Ana's" or "the owner's". */
export function ownerPossessive(o: OwnerConfig): string {
  return o.ownerName ? `${o.ownerName}'s` : "the owner's"
}

/** How prompts refer to the owner: "Ana" or "the owner". */
export function ownerRef(o: OwnerConfig): string {
  return o.ownerName || 'the owner'
}
