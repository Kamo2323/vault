import { defineConfig } from 'vitest/config'
import { fileURLToPath } from 'node:url'

export default defineConfig({
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  // Tests run as "Ana" in Tokyo time (UTC+9, no summer time) with sign-in on (the behaviour the API tests were written for); tests/access.test.ts covers sign-in off
  test: { env: { NEXT_PUBLIC_VAULT_CONFIG: JSON.stringify({ ownerName: 'Ana', signIn: true, timeZone: 'Asia/Tokyo' }) }, environment: 'node', include: ['src/**/*.test.{ts,tsx}', 'tests/**/*.test.{ts,tsx}'], testTimeout: 30000, fileParallelism: false },
})
