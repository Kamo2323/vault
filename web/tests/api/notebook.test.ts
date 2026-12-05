import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { getDb, resetTestDb, useTestDb } from '@/lib/server/db'
import { appendNote, getNotebook, noteStamp, noteText, saveNotebook } from '@/lib/server/notebook'
import { chatSnapshot } from '@/lib/server/chat'
import { createApiKey } from '@/lib/server/auth'
import { GET, PUT } from '@/app/api/notebook/route'
import { GET as helperGet } from '@/app/api/helper/notebook/route'
import { POST as chat } from '@/app/api/chat/route'
import { POST as share } from '@/app/api/share/route'
import { base, request, session } from './fixtures'

beforeEach(async () => { await useTestDb(); vi.stubEnv('VAULT_HELPER_TOKEN', 'test-helper-secret'.padEnd(32, '-')) })
afterEach(() => { resetTestDb(); vi.unstubAllEnvs() })

it('starts empty at version 0; save and get round-trip and bump the version', async () => {
  expect(await getNotebook()).toMatchObject({ body_md: '', version: 0 })
  const first = await saveNotebook('# Plans\n\n- [ ] one', 0)
  expect(first).toMatchObject({ body_md: '# Plans\n\n- [ ] one', version: 1 })
  expect((await saveNotebook('# Plans\n\n- [x] one', 1)).version).toBe(2)
  expect(await getNotebook()).toMatchObject({ body_md: '# Plans\n\n- [x] one', version: 2 })
})

it('a stale version is refused with 409 and the newer text is kept', async () => {
  const cookie = await session()
  await PUT(request('/api/notebook', { body_md: 'from the laptop', version: 0 }, cookie, 'PUT'))
  // the phone still thinks it is at version 0
  const stale = await PUT(request('/api/notebook', { body_md: 'from the phone, older', version: 0 }, cookie, 'PUT'))
  expect(stale.status).toBe(409)
  const body = await stale.json()
  expect(body.error).toBe('Changed on another device. Reload to see it.')
  expect(body.notebook).toMatchObject({ body_md: 'from the laptop', version: 1 })
  expect((await getNotebook()).body_md).toBe('from the laptop')
  // a second stale save of an existing row is refused too
  await PUT(request('/api/notebook', { body_md: 'laptop again', version: 1 }, cookie, 'PUT'))
  expect((await PUT(request('/api/notebook', { body_md: 'phone', version: 1 }, cookie, 'PUT'))).status).toBe(409)
  expect((await getNotebook()).body_md).toBe('laptop again')
})

it('two saves from version 0 at once: exactly one wins', async () => {
  const results = await Promise.allSettled([saveNotebook('a', 0), saveNotebook('b', 0)])
  expect(results.filter(r => r.status === 'fulfilled')).toHaveLength(1)
  expect((await getNotebook()).version).toBe(1)
})

it('needs a session; oversize is refused; helper route needs the helper token', async () => {
  expect((await GET(request('/api/notebook', undefined, '', 'GET'))).status).toBe(401)
  expect((await PUT(request('/api/notebook', { body_md: 'x', version: 0 }, '', 'PUT'))).status).toBe(401)
  const cookie = await session()
  expect((await PUT(request('/api/notebook', { body_md: 'x'.repeat(500_001), version: 0 }, cookie, 'PUT'))).status).toBe(400)
  await saveNotebook('hello', 0)
  expect((await (await GET(request('/api/notebook', undefined, cookie, 'GET'))).json()).notebook.body_md).toBe('hello')
  expect((await helperGet(request('/api/helper/notebook', undefined, '', 'GET'))).status).toBe(401)
  const req = request('/api/helper/notebook', undefined, '', 'GET')
  req.headers.set('authorization', 'Bearer ' + 'test-helper-secret'.padEnd(32, '-'))
  const { notebook } = await (await helperGet(req)).json()
  expect(notebook).toMatchObject({ body_md: 'hello', version: 1 })
  expect(typeof notebook.updated_at).toBe('string')
})

it('appendNote adds a dated line in the configured time zone at the bottom', async () => {
  // vitest.config.ts sets timeZone "Asia/Tokyo": UTC+9 all year; 20:00 UTC is already the next day there
  expect(noteStamp(new Date('2026-11-13T10:42:00Z'))).toBe('13 Nov 2026, 19:42')
  expect(noteStamp(new Date('2026-07-01T20:05:00Z'))).toBe('2 Jul 2026, 05:05')
  const one = await appendNote('buy the domain', new Date('2026-11-13T10:42:00Z'))
  expect(one.body_md).toBe('**13 Nov 2026, 19:42** · buy the domain')
  const two = await appendNote('  call them back ', new Date('2026-11-13T11:00:00Z'))
  expect(two.body_md).toBe('**13 Nov 2026, 19:42** · buy the domain\n\n**13 Nov 2026, 20:00** · call them back')
  expect(two.version).toBe(2)
  await expect(appendNote('   ')).rejects.toThrow()
})

it('noteText recognises note: in any case and nothing else', () => {
  expect(noteText('note: hello')).toBe('hello')
  expect(noteText('  NOTE:hello there')).toBe('hello there')
  expect(noteText('Note :   x')).toBe('x')
  expect(noteText('notebook: nope')).toBeNull()
  expect(noteText('please note: hi')).toBeNull()
})

it('chat note: appends to the notebook, creates no job, and replies with a link', async () => {
  const cookie = await session()
  const res = await chat(request('/api/chat', { text: 'Note: try the new font' }, cookie))
  expect(res.status).toBe(200)
  const turn = await res.json()
  expect(turn.job).toBeNull()
  expect(turn.agentMessage.body).toBe('Added to your notebook. [Open the notebook](/saved/notebook)')
  expect((await getNotebook()).body_md).toMatch(/^\*\*\d{1,2} \w{3} \d{4}, \d\d:\d\d\*\* · try the new font$/)
  const db = await getDb()
  expect(await db.query('SELECT id FROM jobs')).toHaveLength(0)
  const snap = await chatSnapshot()
  expect(snap.messages.map(m => [m.role, m.job_id])).toEqual([['user', null], ['agent', null]])
  // an empty note is refused and nothing is added
  expect((await chat(request('/api/chat', { text: 'note:   ' }, cookie))).status).toBe(400)
  // a normal link still makes a job
  expect((await (await chat(request('/api/chat', { text: 'https://example.com' }, cookie))).json()).job).toMatchObject({ kind: 'add' })
})

it('/api/share accepts note: without a link', async () => {
  const { key } = await createApiKey('Phone')
  const res = await share(new Request(base + '/api/share', { method: 'POST', headers: { authorization: 'Bearer ' + key, 'content-type': 'application/json' }, body: JSON.stringify({ text: 'note: from my phone' }) }))
  expect(res.status).toBe(200)
  expect((await getNotebook()).body_md).toContain('from my phone')
  const none = await share(new Request(base + '/api/share', { method: 'POST', headers: { authorization: 'Bearer ' + key, 'content-type': 'application/json' }, body: JSON.stringify({ text: 'just words' }) }))
  expect(none.status).toBe(400)
})
