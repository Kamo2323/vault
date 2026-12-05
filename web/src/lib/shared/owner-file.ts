// Node-only loader for vault.config.json. Used by next.config.ts, the helper
// and the MCP server. Never import this from client code.
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { normalizeOwner, ownerFromEnv, type OwnerConfig } from './owner'

/** The repo root: three levels above web/src/lib/shared. */
export const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..')

/** Reads vault.config.json (VAULT_CONFIG overrides the path); env vars fill in when the file is missing. */
export function loadOwnerConfig(env: Record<string, string | undefined> = process.env): OwnerConfig {
  const file = env.VAULT_CONFIG || path.join(REPO_ROOT, 'vault.config.json')
  let fromFile: Record<string, unknown> = {}
  try { fromFile = JSON.parse(readFileSync(file, 'utf8')) } catch { /* no file: env and defaults */ }
  return normalizeOwner({ ...ownerFromEnv(env), ...fromFile })
}
