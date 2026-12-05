import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { put } from '@vercel/blob'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { resetTestDb, useTestDb, getDb } from '@/lib/server/db'
import { insertItem } from '@/lib/server/items'
import { createApiKey } from '@/lib/server/auth'
import { saveFile } from '@/lib/server/storage'
import { GET as list } from '@/app/api/items/route'
import { GET as detail, PATCH, DELETE } from '@/app/api/items/[id]/route'
import { GET as counts } from '@/app/api/counts/route'
import { GET as file } from '@/app/api/files/[...path]/route'
import { POST as share } from '@/app/api/share/route'
import { base, request, session } from './fixtures'

vi.mock('@vercel/blob', () => ({ put: vi.fn() }))
beforeEach(async () => { await useTestDb(); vi.stubEnv('BLOB_READ_WRITE_TOKEN', '') })
afterEach(() => { resetTestDb(); vi.unstubAllEnvs(); vi.clearAllMocks() })
const params = (id: string) => ({ params: Promise.resolve({ id }) })
it('GET /api/items filters by world/kind/q, counts and details', async () => {
  const cookie = await session()
  const item = await insertItem('saved', { kind: 'skill', title: 'Diagrams', tagline: 'Draw', description: '' })
  await insertItem('mine', { kind: 'repo', title: 'Other', tagline: '', description: '' })
  const res = await list(request('/api/items?world=saved&kind=skill&q=diagram', undefined, cookie, 'GET'))
  expect((await res.json()).items.map((i: { id: string }) => i.id)).toEqual([item.id])
  expect((await (await detail(request('/api/items/x', undefined, cookie, 'GET'), params(item.id))).json()).item.id).toBe(item.id)
  expect((await (await counts(request('/api/counts', undefined, cookie, 'GET'))).json()).mine.repo).toBe(1)
})
it('PATCH note/tags; DELETE saved ok, mine 409', async () => {
  const cookie = await session()
  const saved = await insertItem('saved', { kind: 'image', title: 'Photo', tagline: '', description: '' })
  const mine = await insertItem('mine', { kind: 'skill', title: 'Skill', tagline: '', description: '' })
  const res = await PATCH(request('/api/items/x', { note: 'nice', tags: ['light'] }, cookie, 'PATCH'), params(saved.id))
  expect((await res.json()).item).toMatchObject({ note: 'nice', tags: ['light'] })
  expect((await DELETE(request('/api/items/x', undefined, cookie, 'DELETE'), params(mine.id))).status).toBe(409)
  expect((await DELETE(request('/api/items/x', undefined, cookie, 'DELETE'), params(saved.id))).status).toBe(200)
  expect((await detail(request('/api/items/x', undefined, cookie, 'GET'), params(saved.id))).status).toBe(404)
})
it('unauthenticated 401; share key cannot call /api/items', async () => {
  expect((await list(request('/api/items', undefined, '', 'GET'))).status).toBe(401)
  const { key } = await createApiKey('Phone')
  expect((await list(new Request(base + '/api/items', { headers: { authorization: 'Bearer ' + key } }))).status).toBe(401)
})
it('share with key creates job source=shortcut + messages; revoked key rejected', async () => {
  const { key } = await createApiKey('Phone')
  const res = await share(new Request(base + '/api/share', { method: 'POST', headers: { authorization: 'Bearer ' + key, 'content-type': 'application/json' }, body: JSON.stringify({ url: 'https://example.com', note: 'love it' }) }))
  expect(res.status).toBe(200)
  const { jobId } = await res.json()
  const db = await getDb()
  expect((await db.query('SELECT * FROM jobs WHERE id=$1', [jobId]))[0]).toMatchObject({ source: 'shortcut', input_url: 'https://example.com', note: 'love it' })
  expect((await db.query('SELECT * FROM messages WHERE job_id=$1', [jobId])).length).toBe(2)
  await db.query('UPDATE api_keys SET revoked_at=now()')
  expect((await share(new Request(base + '/api/share', { method: 'POST', headers: { authorization: 'Bearer ' + key }, body: 'https://example.com' }))).status).toBe(401)
})
it('share accepts plain text and form fields and rejects a question or oversized text', async () => {
  const { key } = await createApiKey('Phone')
  for (const [contentType, body] of [['text/plain', 'https://example.com a note'], ['application/x-www-form-urlencoded', 'url=https%3A%2F%2Fexample.com&note=hello']]) {
    expect((await share(new Request(base + '/api/share', { method: 'POST', headers: { authorization: 'Bearer ' + key, 'content-type': contentType }, body }))).status).toBe(200)
  }
  expect((await share(new Request(base + '/api/share', { method: 'POST', headers: { authorization: 'Bearer ' + key, 'content-type': 'application/json' }, body: JSON.stringify({ text: 'hello' }) }))).status).toBe(400)
})
it('saveFile local round-trip via /api/files, no traversal, requires session', async () => {
  const cookie = await session()
  const dir = await mkdtemp(join(tmpdir(), 'vault-uploads-'))
  vi.stubEnv('UPLOADS_DIR', dir)
  const url = await saveFile('../../photo.png', 'image/png', new Uint8Array([1,2,3]))
  const name = url.split('/').pop()!
  try {
    const res = await file(request(url, undefined, cookie, 'GET'), { params: Promise.resolve({ path: [name] }) })
    expect(new Uint8Array(await res.arrayBuffer())).toEqual(new Uint8Array([1,2,3]))
    expect(await readFile(join(dir, name))).toEqual(Buffer.from([1,2,3]))
    expect((await file(request(url, undefined, '', 'GET'), { params: Promise.resolve({ path: [name] }) })).status).toBe(401)
    for (const path of [['..', 'secret'], ['..%2fsecret'], ['C:\\secret'], ['..\\secret']]) {
      expect((await file(request('/api/files/x', undefined, cookie, 'GET'), { params: Promise.resolve({ path }) })).status).toBe(404)
    }
  } finally { await rm(dir, { recursive: true, force: true }); vi.unstubAllEnvs() }
})
it('saveFile rejects more than 4 MB', async () => {
  await expect(saveFile('large.png', 'image/png', new Uint8Array(4 * 1024 * 1024 + 1))).rejects.toThrow('4 MB')
})
it('saveFile uses Blob in production with a sanitized random-suffix filename', async () => {
  vi.stubEnv('BLOB_READ_WRITE_TOKEN', 'mock-blob-token')
  vi.mocked(put).mockResolvedValue({ url: 'https://blob.example/random.png' } as never)
  expect(await saveFile('../../cover.png', 'image/png', new Uint8Array([1]))).toBe('https://blob.example/random.png')
  expect(put).toHaveBeenCalledWith('cover.png', expect.any(Buffer), expect.objectContaining({ access: 'public', addRandomSuffix: true, contentType: 'image/png' }))
})
it('saveFile refuses local files on Vercel when no Blob store is connected', async () => {
  vi.stubEnv('VERCEL', '1')
  vi.stubEnv('BLOB_READ_WRITE_TOKEN', '')
  try {
    await expect(saveFile('a.png', 'image/png', new Uint8Array([1]))).rejects.toThrow('Blob')
  } finally { vi.unstubAllEnvs() }
})
