// Shared by screens.ts and smoke.ts. Both scripts create and remove data (chat
// messages, jobs, a saved item, share keys, notes), so they only run against a
// throwaway vault on this machine.
//
//   Terminal 1 (a scratch database, not .data/vault):
//     (stop any other dev server first; DATABASE_URL must not be set, it would pick Neon)
//     PGLITE_DIR=../.data/e2e npm run seed        (dev server stopped while seeding)
//     PGLITE_DIR=../.data/e2e npm run dev
//   Terminal 2:
//     VAULT_E2E=1 npx tsx tests/e2e/screens.ts
//     VAULT_E2E=1 npx tsx tests/e2e/smoke.ts
//
// Delete ../.data/e2e (repo root) to start over. The scripts also refuse to start if the chat
// already holds messages or jobs, and they only remove what they created.

import { existsSync, mkdirSync } from 'node:fs'
import path from 'node:path'

export function requireThrowawayVault(base: string) {
  let local = false
  try {
    const u = new URL(base)
    local = u.protocol === 'http:' && u.hostname === 'localhost'
  } catch {
    local = false
  }
  if (!local || process.env.VAULT_E2E !== '1' || process.env.DATABASE_URL) {
    console.error(
      [
        'Refusing to run: these scripts delete chat history, jobs and items.',
        `  VAULT_URL must be http://localhost:<port> (is "${base}"), VAULT_E2E=1 must be set, and DATABASE_URL must not be.`,
        '  Point them at a throwaway database: start the dev server with PGLITE_DIR=../.data/e2e,',
        '  then run with VAULT_E2E=1. See the comment at the top of tests/e2e/guard.ts.',
      ].join('\n'),
    )
    process.exit(2)
  }
}

/** Where the signed-in session lives; kept apart from anything belonging to the real vault. */
export function e2eStatePath() {
  const dir = path.resolve(process.cwd(), '.data', 'e2e')
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true })
  return path.join(dir, 'screens-session.json')
}
