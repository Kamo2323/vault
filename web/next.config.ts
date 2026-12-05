import type { NextConfig } from 'next'
import { loadOwnerConfig } from './src/lib/shared/owner-file'

// vault.config.json (repo root), inlined for server and client code. See src/lib/shared/owner-client.ts.
const owner = loadOwnerConfig()

const config: NextConfig = {
  env: { NEXT_PUBLIC_VAULT_CONFIG: JSON.stringify(owner) },
  // PGlite ships WASM + data files; keep it out of the server bundle.
  serverExternalPackages: ['@electric-sql/pglite'],
  images: { unoptimized: true },
  // Never tell other sites the vault's address. X's video server refuses a
  // video when the request names another site as its referrer (403), and
  // plays it when none is named, so this is what lets saved X videos play in
  // the vault. The vault's own API is unaffected: its fetch() calls still send
  // Origin, which is what http.ts checks.
  async headers() {
    // No other site may frame the vault (with sign-in off, a framed vault would act as you).
    return [{ source: '/(.*)', headers: [
      { key: 'Referrer-Policy', value: 'no-referrer' },
      { key: 'X-Frame-Options', value: 'DENY' },
      { key: 'Content-Security-Policy', value: "frame-ancestors 'none'" },
    ] }]
  },
}

export default config
