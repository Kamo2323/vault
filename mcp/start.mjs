// Plain-Node entry for the vault MCP server: `node <repo>/mcp/start.mjs`.
// Works from any working directory and needs no shell wrapper, npx or tsx on PATH:
// it registers tsx from this folder's node_modules, then loads src/index.ts.
// The server reads VAULT_URL and VAULT_HELPER_TOKEN from ../helper/.env next to
// this file (environment variables win), and the owner config from vault.config.json
// at the repo root (VAULT_CONFIG overrides the path).
import { register } from 'tsx/esm/api'

register()
const { runMain } = await import('./src/index.ts')
runMain()
