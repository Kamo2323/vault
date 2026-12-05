// Signs a browser on this PC in to the THROWAWAY test vault, so a local preview
// can be looked at by hand (for example in the Claude desktop app's browser
// pane). It hands over the session screens.ts saved, once, and exits:
//
//   npx tsx tests/e2e/pane-session.ts          (then open http://localhost:3998 in that browser)
//
// It listens on this machine only, answers one request, and only ever reads
// the test session file. It cannot sign anyone in to the real vault.

import { createServer } from 'node:http'
import { existsSync, readFileSync } from 'node:fs'
import { e2eStatePath } from './guard'

const NEXT = process.argv[2] ?? 'http://localhost:3000/'
if (!/^http:\/\/localhost:\d+\//.test(NEXT)) throw new Error('The page to open afterwards must be on http://localhost')
const file = e2eStatePath()
if (!existsSync(file)) throw new Error(`No saved test session at ${file}. Run tests/e2e/screens.ts first.`)
const state = JSON.parse(readFileSync(file, 'utf8')) as { cookies: { name: string; value: string; domain: string; expires: number }[] }
const cookie = state.cookies.find((c) => c.name === 'vault_session' && c.domain === 'localhost')
if (!cookie) throw new Error('The saved test session has no vault_session cookie for localhost')

const server = createServer((req, res) => {
  res.writeHead(302, {
    'Set-Cookie': `vault_session=${cookie.value}; Path=/; HttpOnly; SameSite=Lax; Expires=${new Date(cookie.expires * 1000).toUTCString()}`,
    Location: NEXT,
    'Cache-Control': 'no-store',
  })
  res.end()
  server.close()
})
server.listen(3998, '127.0.0.1', () => console.log(`Open http://localhost:3998 once; it signs in to the test vault and goes on to ${NEXT}`))
setTimeout(() => {
  console.log('Nobody came within two minutes; stopping.')
  process.exit(0)
}, 120_000).unref()
