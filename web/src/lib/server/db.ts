// One tiny SQL adapter, two engines:
//   - local dev / tests: PGlite (Postgres in WASM) in PGLITE_DIR (default ../.data/pglite, outside web/ so the dev watcher ignores writes)
//   - production (Vercel): Neon over HTTP when DATABASE_URL is set
// Same SQL text with $1..$n parameters in both. Single statements only
// (Neon HTTP runs one statement per call); make atomic changes one statement.

import { SCHEMA_SQL } from './schema'

export interface Db {
  query<T = Record<string, unknown>>(text: string, params?: unknown[]): Promise<T[]>
}

type GlobalWithDb = typeof globalThis & { __vaultDb?: Promise<Db>; __vaultTestDb?: Db }
const g = globalThis as GlobalWithDb

function splitStatements(sql: string): string[] {
  return sql
    .split(/;\s*\n/)
    .map((s) => s.trim())
    .filter(Boolean)
}

async function migrate(db: Db) {
  for (const statement of splitStatements(SCHEMA_SQL)) await db.query(statement)
}

async function openPglite(dataDir: string): Promise<Db> {
  const { PGlite } = await import('@electric-sql/pglite')
  if (dataDir !== 'memory://') {
    const { mkdirSync } = await import('node:fs')
    mkdirSync(dataDir, { recursive: true })
  }
  const pg = dataDir === 'memory://' ? new PGlite() : new PGlite(dataDir)
  await pg.waitReady
  const db: Db = {
    async query<T>(text: string, params: unknown[] = []) {
      const result = await pg.query<T>(text, params)
      return result.rows
    },
  }
  return db
}

async function openNeon(url: string): Promise<Db> {
  const { neon } = await import('@neondatabase/serverless')
  const sql = neon(url)
  return {
    async query<T>(text: string, params: unknown[] = []) {
      return (await sql.query(text, params)) as T[]
    },
  }
}

/** The process-wide database, migrated. */
export function getDb(): Promise<Db> {
  if (g.__vaultTestDb) return Promise.resolve(g.__vaultTestDb)
  if (!g.__vaultDb) {
    g.__vaultDb = (async () => {
      const url = process.env.DATABASE_URL
      const db = url ? await openNeon(url) : await openPglite(process.env.PGLITE_DIR || '../.data/pglite')
      await migrate(db)
      return db
    })()
    g.__vaultDb.catch(() => {
      g.__vaultDb = undefined
    })
  }
  return g.__vaultDb
}

/** Tests: a fresh in-memory database, migrated, used by getDb() until reset. */
export async function useTestDb(): Promise<Db> {
  const db = await openPglite('memory://')
  await migrate(db)
  g.__vaultTestDb = db
  return db
}

export function resetTestDb() {
  g.__vaultTestDb = undefined
}

// ---------- row helpers shared by every query module ----------

export function iso(value: unknown): string {
  if (value instanceof Date) return value.toISOString()
  if (value === null || value === undefined) return ''
  return new Date(String(value)).toISOString()
}

export function isoOrNull(value: unknown): string | null {
  return value === null || value === undefined ? null : iso(value)
}

export function json<T>(value: unknown, fallback: T): T {
  if (value === null || value === undefined) return fallback
  if (typeof value === 'string') {
    try {
      return JSON.parse(value) as T
    } catch {
      return fallback
    }
  }
  return value as T
}

export function newId(): string {
  return crypto.randomUUID()
}
