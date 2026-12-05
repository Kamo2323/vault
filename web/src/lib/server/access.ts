// Who may open the vault. With sign-in off (the default) there are no
// sessions: the vault answers only requests addressed to this computer
// (Host localhost, 127.0.0.1 or [::1]), which also blocks DNS rebinding and a
// hosted copy left open. With sign-in on, passkey sessions guard everything.
// No Node-only imports: src/proxy.ts uses this too.
import { normalizeOwner } from '../shared/owner'

/** Read on every call (not once at import) so tests can switch modes. */
export function signInEnabled(): boolean {
  try {
    return normalizeOwner(JSON.parse(process.env.NEXT_PUBLIC_VAULT_CONFIG || '{}')).signIn
  } catch {
    return false
  }
}

const LOCAL = new Set(['localhost', '127.0.0.1', '[::1]'])

/** True for "localhost", "127.0.0.1" or "[::1]", with or without a port. Anything else, or no host, is false. */
export function isLocalHost(host: string | null | undefined): boolean {
  if (!host) return false
  const h = host.trim().toLowerCase()
  const name = h.startsWith('[') ? h.slice(0, h.indexOf(']') + 1) : h.split(':')[0]
  const port = h.slice(name.length)
  if (port && !/^:\d{1,5}$/.test(port)) return false
  return LOCAL.has(name)
}

/** The request's Host header, or the host of its URL when no header was sent. */
export function requestHost(req: Request): string | null {
  return req.headers.get('host') ?? (URL.canParse(req.url) ? new URL(req.url).host : null)
}

/** With sign-in off, whether this request may be answered. Always true with sign-in on. */
export function hostAllowed(host: string | null | undefined): boolean {
  return signInEnabled() || isLocalHost(host)
}

export const LOCAL_ONLY_TEXT =
  'This vault only opens on the computer it runs on (localhost). To open it from anywhere else, turn on passkey sign-in ("signIn": true in vault.config.json) before putting it online.'

const LOCAL_ONLY_PAGE = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Not available</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#0d0f14;color:#d9dce3;font:16px/1.5 system-ui,sans-serif}main{max-width:32rem;padding:24px}h1{font-size:20px;font-weight:600;margin:0 0 8px}p{margin:0;color:#9aa0ab}</style></head>
<body><main><h1>Not available here</h1><p>${LOCAL_ONLY_TEXT.replace(/"/g, '&quot;')}</p></main></body></html>`

/** The 403 a non-local request gets while sign-in is off. */
export function localOnlyResponse(): Response {
  return new Response(LOCAL_ONLY_PAGE, { status: 403, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } })
}
