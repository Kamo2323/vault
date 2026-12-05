import { afterEach, beforeEach, expect, it } from 'vitest'
import { useTestDb, resetTestDb, getDb } from '@/lib/server/db'
import { createChatTurn } from '@/lib/server/chat'
import { createApiKey } from '@/lib/server/auth'
import { POST as share } from '@/app/api/share/route'
import { POST as chat } from '@/app/api/chat/route'
import { base, request, session } from './fixtures'

beforeEach(async () => { await useTestDb() })
afterEach(() => { resetTestDb() })
const error = { error: 'The queue is full; your computer may be offline.' }
async function seed(count: number) {
  await (await getDb()).query("INSERT INTO jobs (id,kind,input_text) SELECT x::text,'question','Q' FROM generate_series(1,$1::int) x", [count])
}
it('createChatTurn rejects a full queue without creating orphan messages', async () => {
  await seed(50)
  await expect(createChatTurn('Question', 'web')).rejects.toMatchObject({ status: 429, message: error.error })
  expect(await (await getDb()).query('SELECT id FROM messages')).toHaveLength(0)
  expect(await (await getDb()).query('SELECT id FROM jobs')).toHaveLength(50)
})
it('share and session chat return the clear 429 queue error', async () => {
  await seed(50)
  const { key } = await createApiKey('Phone')
  const shared = await share(new Request(base + '/api/share', { method: 'POST', headers: { authorization: 'Bearer ' + key }, body: 'https://example.com' }))
  expect(shared.status).toBe(429)
  expect(await shared.json()).toEqual(error)
  const response = await chat(request('/api/chat', { text: 'Question' }, await session()))
  expect(response.status).toBe(429)
  expect(await response.json()).toEqual(error)
})
it('concurrent turns cannot overfill the queue, and completed jobs do not count', async () => {
  await seed(49)
  const responses = await Promise.allSettled([createChatTurn('A', 'web'), createChatTurn('B', 'shortcut')])
  expect(responses.filter(r => r.status === 'fulfilled')).toHaveLength(1)
  expect(responses.find(r => r.status === 'rejected')).toMatchObject({ reason: { status: 429 } })
  const db = await getDb()
  expect(await db.query('SELECT id FROM messages')).toHaveLength(2)
  await db.query("UPDATE jobs SET status='done'")
  expect((await createChatTurn('Next', 'web')).job.status).toBe('queued')
})
