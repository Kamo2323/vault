'use client'

// The add chat's live state: polls GET /api/chat every 1.5 s while a job is
// running, every 5 s while one waits for the helper (it checks for jobs once
// a minute), every 15 s otherwise, and not at all while the tab is
// hidden. When an add finishes, the page refreshes so grids show the new card.

import { useCallback, useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import type { HelperStatus, Item, Job, Message } from '@/lib/types'
import { api, isSessionEnded } from './api'

export interface ChatSnapshot {
  messages: Message[]
  jobs: Job[]
  items: Item[]
  helper: HelperStatus
}

const FAST = 1500
const QUEUED = 5000
const SLOW = 15000

export function isLive(job: Job | undefined) {
  return Boolean(job && (job.status === 'queued' || job.status === 'running'))
}

/** What the effect-scoped poller exposes to send/clear. */
interface Poller {
  /** Drop any request in flight (its answer would predate the change) and fetch again after `delay`. */
  restart: (delay: number) => void
}

export function useChat() {
  const router = useRouter()
  const routerRef = useRef(router)
  routerRef.current = router
  const [snap, setSnap] = useState<ChatSnapshot | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [sending, setSending] = useState(false)
  const statuses = useRef(new Map<string, Job['status']>())
  const poller = useRef<Poller | null>(null)

  // One polling loop per mount. Everything it needs is closed over here, so a
  // late response from a previous mount can never touch this one: `disposed`
  // gates every await, requests are single-flight, each carries an id, and only
  // the newest id is allowed to write state.
  useEffect(() => {
    let disposed = false
    let stopped = false // the session ended: no more polling
    let timer: ReturnType<typeof setTimeout> | null = null
    let inflight: AbortController | null = null
    let issued = 0
    let pace = SLOW

    const clearTimer = () => {
      if (timer) clearTimeout(timer)
      timer = null
    }

    const arm = (delay: number) => {
      clearTimer()
      if (disposed || stopped || document.hidden) return
      timer = setTimeout(tick, delay)
    }

    const load = async () => {
      const id = ++issued
      const ctl = new AbortController()
      inflight = ctl
      try {
        const next = await api<ChatSnapshot>('/api/chat', { signal: ctl.signal })
        if (disposed || id !== issued) return // a newer request (or a send/clear) superseded this one
        let finished = false
        for (const job of next.jobs) {
          const before = statuses.current.get(job.id)
          if (before && before !== job.status && (job.status === 'done' || job.status === 'failed')) finished = true
          statuses.current.set(job.id, job.status)
        }
        pace = next.jobs.some((j) => j.status === 'running') ? FAST : next.jobs.some(isLive) ? QUEUED : SLOW
        setSnap(next)
        setError(null)
        if (finished) routerRef.current.refresh()
      } catch (e) {
        if (disposed || ctl.signal.aborted || id !== issued) return
        if (isSessionEnded(e)) {
          stopped = true
          return
        }
        setError(e instanceof Error ? e.message : 'Could not reach the vault.')
      } finally {
        if (inflight === ctl) inflight = null
      }
    }

    async function tick() {
      timer = null
      if (disposed || stopped || document.hidden) return
      if (inflight) return arm(250) // single flight: wait for the one already out
      await load()
      arm(pace)
    }

    const onVisibility = () => {
      if (document.hidden) {
        clearTimer()
        inflight?.abort()
        inflight = null
      } else {
        arm(0)
      }
    }

    poller.current = {
      restart: (delay) => {
        ++issued // anything in flight is now stale
        inflight?.abort()
        inflight = null
        pace = FAST
        arm(delay)
      },
    }
    document.addEventListener('visibilitychange', onVisibility)
    arm(0)

    return () => {
      disposed = true
      poller.current = null
      document.removeEventListener('visibilitychange', onVisibility)
      clearTimer()
      inflight?.abort()
    }
  }, [])

  const send = useCallback(async (text: string) => {
    setSending(true)
    try {
      // A `note:` message has no job: it went straight into the notebook
      const turn = await api<{ message: Message; agentMessage: Message; job: Job | null }>('/api/chat', {
        method: 'POST',
        json: { text },
      })
      if (turn.job) statuses.current.set(turn.job.id, turn.job.status)
      const jobs = turn.job ? [turn.job] : []
      setSnap((s) =>
        s
          ? { ...s, messages: [...s.messages, turn.message, turn.agentMessage], jobs: [...s.jobs, ...jobs] }
          : { messages: [turn.message, turn.agentMessage], jobs, items: [], helper: { online: false, last_seen_at: null } },
      )
      setError(null)
      poller.current?.restart(FAST)
      return true
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not send that.')
      return false
    } finally {
      setSending(false)
    }
  }, [])

  const clear = useCallback(async () => {
    try {
      await api('/api/chat', { method: 'DELETE' })
      setSnap((s) => (s ? { ...s, messages: [] } : s))
      poller.current?.restart(FAST)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not clear the chat.')
    }
  }, [])

  return { snap, error, sending, send, clear }
}
