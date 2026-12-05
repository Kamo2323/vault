import { z } from 'zod'
import type { Job, Message, Item, HelperStatus } from '../types'
import { firstUrl } from '../shared/match-keys'
import { getDb, iso, isoOrNull, json, newId } from './db'
import { getItemsByIds } from './items'
import { HttpError, mutationVersion } from './http'
import { appendNote, noteText } from './notebook'

export function rowToJob(r: Record<string, unknown>): Job {
  return { id: String(r.id), kind: r.kind as Job['kind'], status: r.status as Job['status'], input_url: r.input_url as string | null,
    input_text: String(r.input_text), note: String(r.note), steps: json(r.steps, []), result_item_ids: json(r.result_item_ids, []),
    answer_md: r.answer_md as string | null, error: r.error as string | null, source: r.source as Job['source'],
    created_at: iso(r.created_at), claimed_at: isoOrNull(r.claimed_at), finished_at: isoOrNull(r.finished_at) }
}
export function rowToMessage(r: Record<string, unknown>): Message {
  return { id: String(r.id), role: r.role as Message['role'], body: String(r.body), job_id: r.job_id as string | null, created_at: iso(r.created_at) }
}
export async function createChatTurn(text: string, source: 'web' | 'shortcut'): Promise<{ message: Message; agentMessage: Message; job: Job }> {
  text = z.string().trim().min(1).max(2000).parse(text)
  const rawUrl = firstUrl(text), url = rawUrl ? (/^https?:\/\//i.test(rawUrl) ? rawUrl : 'https://' + rawUrl) : null
  const note = rawUrl ? text.replace(rawUrl, '').trim() : ''
  const db = await getDb(), jobId = newId(), userId = newId(), agentId = newId()
  for (let attempt = 0; attempt < 20; attempt++) {
    const version = await mutationVersion()
    const rows = await db.query(`WITH guard AS (UPDATE helper_status SET version=version WHERE id=2 AND xmin::text=$9 RETURNING id),
      turn_time AS MATERIALIZED (
        SELECT greatest(clock_timestamp(),coalesce((SELECT max(created_at) + interval '2 microseconds' FROM jobs),clock_timestamp())) AS at),
      job AS (INSERT INTO jobs (id, kind, input_url, input_text, note, source, created_at) SELECT $1,$2,$3,$4,$5,$6,at FROM turn_time
        WHERE EXISTS (SELECT 1 FROM guard) AND (SELECT count(*) FROM jobs WHERE status='queued') < 50 RETURNING *),
      user_message AS (INSERT INTO messages (id, role, body, job_id, created_at) SELECT $7,'user',$4,id,created_at FROM job RETURNING *),
      agent_message AS (INSERT INTO messages (id, role, body, job_id, created_at) SELECT $8,'agent','',id,created_at + interval '1 microsecond' FROM job RETURNING *)
      SELECT EXISTS (SELECT 1 FROM guard) AS applied,(SELECT row_to_json(job) FROM job) AS job,
      (SELECT row_to_json(user_message) FROM user_message) AS message,
      (SELECT row_to_json(agent_message) FROM agent_message) AS agent`, [jobId, url ? 'add' : 'question', url, text, note, source, userId, agentId, version])
    if (!rows[0].applied) continue
    if (!rows[0].job) throw new HttpError(429, 'The queue is full; your computer may be offline.')
    return { job: rowToJob(json(rows[0].job, {})), message: rowToMessage(json(rows[0].message, {})), agentMessage: rowToMessage(json(rows[0].agent, {})) }
  }
  throw new HttpError(409, 'Vault changed while queuing; try again')
}

export const HELPER_OFFLINE_MS = 7 * 60_000

export async function helperStatus(): Promise<HelperStatus> {
  const rows = await (await getDb()).query('SELECT last_seen_at FROM helper_status WHERE id = 1')
  const last_seen_at = isoOrNull(rows[0]?.last_seen_at)
  // The helper sends a heartbeat every 3 minutes (helper/src/loop.ts), so allow two to go missing.
  return { online: !!last_seen_at && Date.now() - new Date(last_seen_at).getTime() < HELPER_OFFLINE_MS, last_seen_at }
}
export async function chatSnapshot(): Promise<{ messages: Message[]; jobs: Job[]; items: Item[]; helper: HelperStatus }> {
  const db = await getDb()
  const messages = (await db.query('SELECT * FROM (SELECT * FROM messages ORDER BY created_at DESC, id DESC LIMIT 50) latest ORDER BY created_at, id')).map(rowToMessage)
  const ids = [...new Set(messages.map(m => m.job_id).filter((id): id is string => !!id))]
  const jobs = ids.length ? (await db.query('SELECT * FROM jobs WHERE id = ANY($1::text[]) ORDER BY created_at, id', [ids])).map(rowToJob) : []
  const items = await getItemsByIds([...new Set(jobs.flatMap(j => j.result_item_ids))])
  return { messages, jobs, items, helper: await helperStatus() }
}

/**
 * `note: ...` goes straight into the notebook: no job, no helper, works with the PC off.
 * The two messages are the whole turn (his words, then the reply with a link).
 */
export async function createNoteTurn(text: string, at: Date = new Date()): Promise<{ message: Message; agentMessage: Message; job: null }> {
  text = z.string().trim().min(1).max(2000).parse(text)
  const note = noteText(text)
  if (note === null) throw new HttpError(400, 'Not a note')
  await appendNote(note, at)
  const db = await getDb()
  const rows = await db.query(`WITH t AS MATERIALIZED (SELECT greatest(clock_timestamp(),coalesce((SELECT max(created_at) + interval '2 microseconds' FROM messages),clock_timestamp())) AS at),
    u AS (INSERT INTO messages (id, role, body, job_id, created_at) SELECT $1,'user',$2,NULL,at FROM t RETURNING *),
    a AS (INSERT INTO messages (id, role, body, job_id, created_at) SELECT $3,'agent',$4,NULL,at + interval '1 microsecond' FROM t RETURNING *)
    SELECT (SELECT row_to_json(u) FROM u) AS message, (SELECT row_to_json(a) FROM a) AS agent`,
    [newId(), text, newId(), 'Added to your notebook. [Open the notebook](/saved/notebook)'])
  return { job: null, message: rowToMessage(json(rows[0].message, {})), agentMessage: rowToMessage(json(rows[0].agent, {})) }
}
