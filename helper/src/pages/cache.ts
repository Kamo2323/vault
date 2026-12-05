import { createHash } from 'node:crypto'
import { mkdir, rename, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { readJson } from '../scan/common'
export function contentHash(source: unknown): string { return createHash('sha256').update(JSON.stringify(source)).digest('hex') }
export class PageCache {
  private data: Record<string, unknown> | undefined
  private loading?: Promise<void>
  private queue: Promise<unknown> = Promise.resolve()
  private inFlight = new Map<string, Promise<any>>()
  constructor(private file: string) {}
  async get<T>(hash: string): Promise<T | undefined> {
    this.loading ??= (async () => { this.data = await readJson(this.file) })()
    await this.loading
    const value: any = this.data![hash]
    if (value?._retryAfter && value._retryAfter <= Date.now()) { delete this.data![hash]; return undefined }
    return this.data![hash] as T | undefined
  }
  async prune(hashes: string[]): Promise<void> {
    await this.get(''); const keep = new Set(hashes)
    for (const hash of Object.keys(this.data!)) if (!keep.has(hash)) delete this.data![hash]
    await this.save()
  }
  async invalidate(hash: string): Promise<void> { await this.get(hash); delete this.data![hash] }
  private async save(): Promise<void> {
    this.queue = this.queue.catch(() => {}).then(async () => {
      await mkdir(path.dirname(this.file), { recursive: true })
      await writeFile(`${this.file}.tmp`, JSON.stringify(this.data, null, 2)); await rename(`${this.file}.tmp`, this.file)
    })
    await this.queue
  }
  async getOrCreate<T>(hash: string, generate: () => Promise<T>): Promise<T> {
    const cached = await this.get<T>(hash)
    if (cached !== undefined) return cached
    if (this.inFlight.has(hash)) return this.inFlight.get(hash)!
    const pending = (async () => {
      const value = await generate(); this.data![hash] = value
      await this.save(); return value
    })()
    this.inFlight.set(hash, pending)
    try { return await pending } finally { this.inFlight.delete(hash) }
  }
}
export async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T, index: number) => Promise<R>): Promise<R[]> {
  let next = 0; const out = new Array<R>(items.length)
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) { const i = next++; out[i] = await fn(items[i], i) }
  }))
  return out
}
