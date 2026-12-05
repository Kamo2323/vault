import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { put } from '@vercel/blob'
import { useTestDb, resetTestDb, getDb } from '@/lib/server/db'
import { getItem, insertItem, listItems } from '@/lib/server/items'
import { createChatTurn } from '@/lib/server/chat'
import { claimJob, mutationVersion, setSteps } from '@/lib/server/jobs'
import { saveFile, MAX_UPLOAD } from '@/lib/server/storage'
import { route } from '@/lib/server/http'
import { POST as sync } from '@/app/api/helper/sync/route'
import { POST as complete, maxDuration } from '@/app/api/helper/jobs/[id]/complete/route'
import { POST as upload } from '@/app/api/helper/upload/route'
import { POST as heartbeat } from '@/app/api/helper/heartbeat/route'
import { POST as claim } from '@/app/api/helper/jobs/claim/route'
import { base, request } from './fixtures'

vi.mock('@vercel/blob', () => ({ put: vi.fn() }))
const token = 'review-helper-token'.padEnd(32, '-')
const headers = { authorization: 'Bearer ' + token }
const limit = 4 * 1024 * 1024
const params = (id: string) => ({ params: Promise.resolve({ id }) })
const item = { kind: 'skill' as const, title: 'X', tagline: '', description: '', match_keys: ['skill:x'] }
function helper(path: string, body?: unknown) {
  const req = request('/api/helper/' + path, body)
  req.headers.set('authorization', 'Bearer ' + token)
  return req
}
beforeEach(async () => {
  await useTestDb()
  vi.stubEnv('VAULT_HELPER_TOKEN', token)
  vi.stubEnv('BLOB_READ_WRITE_TOKEN', 'mock-blob-token')
  vi.mocked(put).mockResolvedValue({ url: 'https://blob.example/upload' } as never)
})
afterEach(() => { resetTestDb(); vi.unstubAllEnvs(); vi.restoreAllMocks(); vi.clearAllMocks() })

it('uploads cap at 4 MB', () => {
  expect(MAX_UPLOAD).toBe(limit)
})
it('upload success sends body bytes and sanitizes unsafe content types', async () => {
  const res = await upload(new Request(base + '/api/helper/upload?name=x.html&contentType=text/html', { method: 'POST', headers, body: 'hello' }))
  expect(res.status).toBe(200)
  expect(await res.json()).toEqual({ url: 'https://blob.example/upload' })
  expect(put).toHaveBeenLastCalledWith('x.html', Buffer.from('hello'), expect.objectContaining({ contentType: 'application/octet-stream' }))
})
it.each(['image/png', 'image/webp', 'video/mp4', 'application/pdf', 'text/html', 'application/javascript', 'video/webm'])('upload MIME allowlist: %s', async contentType => {
  await saveFile('asset', contentType, new Uint8Array([1]))
  expect(put).toHaveBeenLastCalledWith('asset', expect.any(Buffer), expect.objectContaining({ contentType: /^(image\/|video\/mp4$|application\/pdf$)/.test(contentType) ? contentType : 'application/octet-stream' }))
})
it.each(['sync', 'complete', 'upload'])('%s rejects declared and chunked oversized bodies with clear 413 JSON', async name => {
  const handler = name === 'sync' ? sync : name === 'upload' ? upload : (req: Request) => complete(req, params('missing'))
  for (const declared of [true, false]) {
    let cancelled = false
    const body = new ReadableStream<Uint8Array>({
      start(controller) { controller.enqueue(new Uint8Array(limit)); controller.enqueue(new Uint8Array([1])); controller.enqueue(new Uint8Array([2])); controller.close() },
      cancel() { cancelled = true },
    })
    const req = new Request(base + '/api/helper/' + name, { method: 'POST', headers: { ...headers, ...(declared ? { 'content-length': String(limit + 1) } : {}) }, body, duplex: 'half' } as RequestInit)
    const res = await handler(req)
    expect(res.status).toBe(413)
    expect((await res.json()).error).toContain('4 MB')
    if (!declared) expect(cancelled).toBe(true)
  }
  expect(await (await getDb()).query('SELECT id FROM items')).toHaveLength(0)
})
it('empty sync needs explicit allowEmpty', async () => {
  const saved = await insertItem('saved', item)
  const mine = { ...item, local_key: 'skill:x', body_md: '', cover_url: null, meta: {} }
  expect((await sync(helper('sync', { kind: 'skill', items: [mine] }))).status).toBe(200)
  const mineId = (await getItem(saved.id))!.graduated_to
  expect(mineId).toBeTruthy()
  const refused = await sync(helper('sync', { kind: 'skill', items: [] }))
  expect(refused.status).toBe(400)
  expect((await getItem(saved.id))!.graduated_to).toBe(mineId)
})
it('removing mine restores graduated saved items', async () => {
  const saved = await insertItem('saved', item)
  const mine = { ...item, local_key: 'skill:x', body_md: '', cover_url: null, meta: {} }
  await sync(helper('sync', { kind: 'skill', items: [mine] }))
  expect((await sync(helper('sync', { kind: 'skill', items: [], allowEmpty: true }))).status).toBe(200)
  expect((await getItem(saved.id))!.graduated_to).toBeNull()
  expect((await listItems({ world: 'saved' })).map(i => i.id)).toEqual([saved.id])
})
it('live step updates refresh claimed_at and prevent stale requeue', async () => {
  const { job } = await createChatTurn('Question', 'web')
  await claimJob()
  await (await getDb()).query("UPDATE jobs SET claimed_at=now()-interval '16 minutes'")
  await setSteps(job.id, [{ label: 'Reading', state: 'active' }])
  expect(await claimJob()).toBeNull()
  expect((await (await getDb()).query("SELECT claimed_at > now()-interval '1 minute' AS alive FROM jobs"))[0].alive).toBe(true)
})
it('running jobs older than two hours fail instead of being retried', async () => {
  const { job } = await createChatTurn('Question', 'web')
  await claimJob()
  await (await getDb()).query("UPDATE jobs SET claimed_at=now()-interval '121 minutes'")
  expect(await claimJob()).toBeNull()
  expect((await (await getDb()).query('SELECT status,error,finished_at FROM jobs WHERE id=$1', [job.id]))[0]).toMatchObject({ status: 'failed', error: 'Timed out', finished_at: expect.any(Date) })
})
it('failed completion ignores items and links without inserting or patching', async () => {
  const existing = await insertItem('saved', item)
  const { job } = await createChatTurn('https://example.com', 'web')
  const res = await complete(helper('jobs/x/complete', { status: 'failed', error: 'blocked', items: [{ ...item, kind: 'reel', match_keys: ['reel:x'] }, { ...item, match_keys: ['skill:x', 'skill:new'] }], linkItemIds: [existing.id, 'missing'] }), params(job.id))
  expect(res.status).toBe(200)
  expect(await res.json()).toEqual({ items: [] })
  expect(await getItem(existing.id)).toEqual(existing)
  expect(await listItems()).toHaveLength(1)
  expect((await (await getDb()).query('SELECT result_item_ids FROM jobs'))[0].result_item_ids).toEqual([])
})
it('unknown job completion returns 404', async () => {
  expect((await complete(helper('jobs/x/complete', { status: 'done' }), params('missing'))).status).toBe(404)
})
it('short helper tokens are unconfigured', async () => {
  vi.stubEnv('VAULT_HELPER_TOKEN', 'short')
  expect((await claim(helper('jobs/claim'))).status).toBe(503)
})
it('completion allows 60 seconds', () => {
  expect(maxDuration).toBe(60)
})
it('heartbeat does not invalidate the mutation guard revision', async () => {
  const before = await mutationVersion()
  expect((await heartbeat(helper('heartbeat', { host: 'PC', version: '1' }))).status).toBe(200)
  expect(await mutationVersion()).toBe(before)
  const db = await getDb()
  const guard = await db.query("UPDATE helper_status SET version=version WHERE id=2 AND xmin::text=$1 RETURNING id", [before])
  expect(guard).toHaveLength(1)
})
it('unexpected errors are logged and return only a generic 500', async () => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => {})
  const error = new Error('private detail')
  const res = await route(async () => { throw error })(request('/api/test'))
  expect(res.status).toBe(500)
  expect(await res.json()).toEqual({ error: 'Request failed' })
  expect(log).toHaveBeenCalledWith(error)
})
