import type { EventEmitter } from 'node:events'
export function installShutdown(events: EventEmitter, controller: AbortController, exit: (code: number) => void): void {
  events.on('SIGINT', () => { if (controller.signal.aborted) exit(130); else controller.abort() })
  events.on('SIGTERM', () => controller.abort())
}
