// The notebook: one long Markdown page with a version number. A save names the version it
// started from; if another device saved in between it is refused (409) and nothing is overwritten.
import { z } from 'zod'
import type { Notebook } from '../types'
import { getDb, iso } from './db'
import { HttpError } from './http'
import { TIME_ZONE } from '../shared/owner-client'

export const NOTEBOOK_ID = 'main'
export const MAX_NOTEBOOK_CHARS = 500_000

export class NotebookConflict extends HttpError {
  constructor(public current: Notebook) { super(409, 'Changed on another device. Reload to see it.') }
}

export const saveNotebookSchema = z.object({ body_md: z.string().max(MAX_NOTEBOOK_CHARS), version: z.number().int().min(0) }).strict()

const toNotebook = (row: Record<string, unknown>): Notebook => ({ body_md: String(row.body_md ?? ''), version: Number(row.version ?? 0), updated_at: iso(row.updated_at) })

export async function getNotebook(): Promise<Notebook> {
  const rows = await (await getDb()).query('SELECT * FROM notebook WHERE id = $1', [NOTEBOOK_ID])
  return rows[0] ? toNotebook(rows[0]) : { body_md: '', version: 0, updated_at: new Date(0).toISOString() }
}

/** Saves `body_md` only if the notebook is still at `baseVersion`. Returns the new state. */
export async function saveNotebook(body_md: string, baseVersion: number): Promise<Notebook> {
  if (body_md.length > MAX_NOTEBOOK_CHARS) throw new HttpError(413, 'The notebook is full (500,000 characters).')
  const db = await getDb()
  let rows = await db.query('UPDATE notebook SET body_md = $1, version = version + 1, updated_at = now() WHERE id = $2 AND version = $3 RETURNING *', [body_md, NOTEBOOK_ID, baseVersion])
  // Nothing saved yet: the first save creates the row (a second device doing the same loses the race)
  if (!rows[0] && baseVersion === 0) {
    rows = await db.query('INSERT INTO notebook (id, body_md, version) VALUES ($1, $2, 1) ON CONFLICT (id) DO NOTHING RETURNING *', [NOTEBOOK_ID, body_md])
  }
  if (!rows[0]) throw new NotebookConflict(await getNotebook())
  return toNotebook(rows[0])
}

/** "13 Nov 2026, 10:42" in the vault's time zone. */
export function noteStamp(at: Date): string {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: TIME_ZONE, day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(at).map(p => [p.type, p.value]))
  return `${parts.day} ${parts.month} ${parts.year}, ${parts.hour}:${parts.minute}`
}

/** Adds a dated line to the bottom: `**13 Nov 2026, 10:42** · text`. */
export async function appendNote(text: string, at: Date = new Date()): Promise<Notebook> {
  const clean = text.trim()
  if (!clean) throw new HttpError(400, 'Write something after note:')
  for (let attempt = 0; attempt < 8; attempt++) {
    const current = await getNotebook()
    const line = `**${noteStamp(at)}** · ${clean}`
    try {
      return await saveNotebook(current.body_md.trim() ? `${current.body_md.replace(/\s+$/, '')}\n\n${line}` : line, current.version)
    } catch (e) {
      if (!(e instanceof NotebookConflict)) throw e
    }
  }
  throw new HttpError(409, 'The notebook was busy. Try again.')
}

/** `note: buy domain` -> "buy domain". Null when the text is not a note. */
export function noteText(text: string): string | null {
  const m = /^\s*note\s*:\s*([\s\S]*)$/i.exec(text)
  return m ? m[1].trim() : null
}
