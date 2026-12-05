// Starts the site on http://localhost:3000 against the throwaway test vault
// (../.data/e2e), never the real one. Used by .claude/launch.json so the
// Claude desktop app's browser pane can open local previews.
//
//   node web/scripts/dev-test-site.mjs           the dev server
//   node web/scripts/dev-test-site.mjs built     the production build (run `next build` first)

import { spawn } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const web = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const env = { ...process.env, PGLITE_DIR: '../.data/e2e', UPLOADS_DIR: '../.data/e2e-uploads' }
// With DATABASE_URL set the site would pick the live database
delete env.DATABASE_URL

const child = spawn(process.execPath, [path.join(web, 'node_modules', 'next', 'dist', 'bin', 'next'), process.argv[2] === 'built' ? 'start' : 'dev', '-p', '3000'], { cwd: web, stdio: 'inherit', env })
child.on('exit', (code) => process.exit(code ?? 0))
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => child.kill(signal))
