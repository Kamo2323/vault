import os from 'node:os'
import { setTimeout as delay } from 'node:timers/promises'
import { VaultApi } from './api'
import type { Job } from './contracts'
import { processJob, safeError } from './jobs/add'
import { syncMine } from './sync'
import { settings } from './config'
import { pruneWorkDirs } from './work'
// Every call below runs a Vercel function and a Neon query, so the idle loop stays slow.
// The website shows the helper offline after 7 minutes without a heartbeat (web/src/lib/server/chat.ts).
export const IDLE_POLL_MS = 60_000
export const HEARTBEAT_MS = 180_000
export const SYNC_MS = 600_000
export async function runIteration(api: VaultApi, handler: (job: Job) => Promise<void> = job => processJob(job, { api })): Promise<boolean> {
  const { job } = await api.post<{ job: Job | null }>('/jobs/claim')
  if (!job) return false
  try { await handler(job) } catch (e) { await api.post(`/jobs/${job.id}/complete`, { status: 'failed', error: safeError(e) }) }
  return true
}
export async function startLoop(api = new VaultApi(), signal?: AbortSignal, deps: { handler?: (job: Job) => Promise<void>; sync?: typeof syncMine; workDir?: string; sleep?: (ms: number, signal?: AbortSignal) => Promise<unknown> } = {}): Promise<void> {
  await pruneWorkDirs(deps.workDir ?? settings.workDir).catch(() => console.warn('Could not clean up old job work folders.'))
  let heartbeating = false
  const heartbeat = async () => { if (heartbeating) return; heartbeating = true; try { await api.post('/heartbeat', { version: '1.0.0', host: os.hostname() }) } catch (e) { console.error(safeError(e)) } finally { heartbeating = false } }
  await heartbeat()
  const timer = setInterval(() => { void heartbeat() }, HEARTBEAT_MS)
  const sleep = deps.sleep ?? ((ms: number, signal?: AbortSignal) => delay(ms, undefined, { signal }))
  let nextSync = 0
  try {
    while (!signal?.aborted) {
      try {
        const worked = await runIteration(api,deps.handler)
        if (worked) continue
        if (Date.now() >= nextSync) {
          nextSync = Date.now() + SYNC_MS
          const synced = await (deps.sync ?? syncMine)(api, { jobWaiting: async () => signal?.aborted || await runIteration(api,deps.handler) })
          // A sync that gave way to a job tries again after the next idle poll, not 10 minutes later.
          if ((synced as { skipped?: boolean } | undefined)?.skipped) nextSync = 0
        }
        if (!signal?.aborted) await sleep(IDLE_POLL_MS, signal)
      } catch (e) { if (signal?.aborted) break; console.error(safeError(e)); await sleep(IDLE_POLL_MS, signal).catch(() => {}) }
    }
  } finally { clearInterval(timer) }
}
