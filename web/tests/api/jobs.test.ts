import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { getDb, useTestDb, resetTestDb } from '@/lib/server/db'
import { insertItem, listItems, getItem } from '@/lib/server/items'
import { createChatTurn, chatSnapshot, helperStatus } from '@/lib/server/chat'
import { claimJob, completeJob } from '@/lib/server/jobs'
import { POST as chat, GET as snapshot, DELETE as clearChat } from '@/app/api/chat/route'
import { POST as heartbeat } from '@/app/api/helper/heartbeat/route'
import { POST as claim } from '@/app/api/helper/jobs/claim/route'
import { POST as steps } from '@/app/api/helper/jobs/[id]/steps/route'
import { POST as complete } from '@/app/api/helper/jobs/[id]/complete/route'
import { GET as helperItems } from '@/app/api/helper/items/route'
import { GET as helperItem } from '@/app/api/helper/items/[id]/route'
import { POST as match } from '@/app/api/helper/match/route'
import { POST as upload } from '@/app/api/helper/upload/route'
import { POST as setup } from '@/app/api/helper/setup-code/route'
import { POST as helperChat } from '@/app/api/helper/chat/route'
import { base, request, session } from './fixtures'

beforeEach(async () => { await useTestDb(); vi.stubEnv('VAULT_HELPER_TOKEN', 'test-helper-secret'.padEnd(32, '-')) })
afterEach(() => { resetTestDb(); vi.unstubAllEnvs() })
const params = (id: string) => ({ params: Promise.resolve({ id }) })
function helper(path: string, body?: unknown, method = 'POST') {
  const req = request('/api/helper/' + path, body, '', method)
  req.headers.set('authorization', 'Bearer ' + 'test-helper-secret'.padEnd(32, '-'))
  return req
}
const input = (title = 'Excalidraw diagrams', key = 'skill:draw') => ({ kind: 'skill' as const, title, tagline: 'Draw things', description: '', match_keys: [key] })
it('chat text with a url makes an add job, note = rest; plain question makes a question job', async () => {
  const cookie = await session()
  const res = await chat(request('/api/chat', { text: 'https://example.com love this nav' }, cookie))
  const turn = await res.json()
  expect(turn.job).toMatchObject({ kind: 'add', status: 'queued', input_url: 'https://example.com', note: 'love this nav', source: 'web' })
  expect(turn.agentMessage).toMatchObject({ body: '', role: 'agent', job_id: turn.job.id })
  const question = await createChatTurn('What was that diagram skill?', 'web')
  expect(question.job).toMatchObject({ kind: 'question', input_url: null })
  expect((await chat(request('/api/chat', { text: '' }, cookie))).status).toBe(400)
  expect((await snapshot(request('/api/chat', undefined, '', 'GET'))).status).toBe(401)
})
it('claim returns oldest queued and marks running; second claim gets the next', async () => {
  const first = await createChatTurn('first question', 'web')
  const second = await createChatTurn('second question', 'web')
  expect(await claimJob()).toMatchObject({ id: first.job.id, status: 'running' })
  expect(await claimJob()).toMatchObject({ id: second.job.id, status: 'running' })
  expect(await claimJob()).toBeNull()
})
it('running job older than 15 minutes is re-queued on claim', async () => {
  const turn = await createChatTurn('question', 'web')
  await claimJob()
  await (await getDb()).query("UPDATE jobs SET claimed_at = now() - interval '16 minutes'")
  expect(await claimJob()).toMatchObject({ id: turn.job.id, status: 'running' })
})
it('complete inserts saved items, fills agent message and is idempotent', async () => {
  const turn = await createChatTurn('https://example.com', 'web')
  const items = await completeJob(turn.job.id, { status: 'done', items: [input()] })
  expect(items[0]).toMatchObject({ world: 'saved', title: 'Excalidraw diagrams' })
  const snap = await chatSnapshot()
  expect(snap.messages.find(m => m.role === 'agent')?.body).toBe('Filed **Excalidraw diagrams** in Saved › Skills.')
  expect(snap.jobs[0]).toMatchObject({ status: 'done', result_item_ids: [items[0].id] })
  expect((await completeJob(turn.job.id, { status: 'done', items: [input('Should not file')] }))[0].id).toBe(items[0].id)
  expect(await listItems()).toHaveLength(1)
})
it('complete skips matching existing non-graduated items and duplicates inside one payload', async () => {
  const existing = await insertItem('mine', { ...input('Kestrel', 'github:owner/kestrel'), kind: 'repo' })
  const turn = await createChatTurn('https://github.com/owner/finch', 'web')
  const items = await completeJob(turn.job.id, { status: 'done', items: [{ ...input('Kestrel again', 'GITHUB:Owner/Kestrel'), kind: 'repo' }] })
  expect(items.map(i => i.id)).toEqual([existing.id])
  expect((await chatSnapshot()).messages.find(m => m.role === 'agent')?.body).toBe('You already have **Kestrel** in Mine › Repos.')
  const second = await createChatTurn('https://example.com', 'web')
  expect(await completeJob(second.job.id, { status: 'done', items: [input(), input()] })).toHaveLength(1)
  expect(await listItems()).toHaveLength(2)
})
it('concurrent different-job completions cannot file the same match key twice', async () => {
  const a = await createChatTurn('https://example.com/a', 'web')
  const b = await createChatTurn('https://example.com/b', 'web')
  const [left, right] = await Promise.all([
    completeJob(a.job.id, { status: 'done', items: [input()] }),
    completeJob(b.job.id, { status: 'done', items: [input()] }),
  ])
  expect(left[0].id).toBe(right[0].id)
  expect(await listItems()).toHaveLength(1)
})
it('overlapping identities in one completion are resolved transitively', async () => {
  const turn = await createChatTurn('https://example.com', 'web')
  const items = await completeJob(turn.job.id, { status: 'done', items: [input('A', 'skill:a'), { ...input('B'), match_keys: ['skill:a', 'skill:b'] }, input('C', 'skill:b')] })
  expect(items).toHaveLength(1)
  expect(items[0].match_keys).toEqual(expect.arrayContaining(['skill:a', 'skill:b']))
})
it('reel + found items are cross-linked, including an existing found item', async () => {
  const found = await insertItem('saved', input())
  const turn = await createChatTurn('https://youtube.com/watch?v=1', 'web')
  const items = await completeJob(turn.job.id, { status: 'done', items: [{ ...input('Reel', 'url:youtube.com/watch?v=1'), kind: 'reel' }, input(), input('Second', 'skill:second')], linkItemIds: [found.id] })
  const reel = items.find(i => i.kind === 'reel')!
  expect(reel.meta.found_item_ids).toHaveLength(2)
  expect((await getItem(found.id))?.meta.from_reel_id).toBe(reel.id)
  expect(items.find(i => i.title === 'Second')?.meta.from_reel_id).toBe(reel.id)
})
it('failed job keeps error and says it failed; question answer is stored', async () => {
  const turn = await createChatTurn('https://example.com', 'web')
  await completeJob(turn.job.id, { status: 'failed', error: 'Download blocked' })
  let snap = await chatSnapshot()
  expect(snap.jobs[0]).toMatchObject({ status: 'failed', error: 'Download blocked' })
  expect(snap.messages.find(m => m.role === 'agent')?.body).toContain('failed')
  expect(snap.messages.find(m => m.role === 'agent')?.body).toContain('Download blocked')
  const question = await createChatTurn('Which skill?', 'web')
  await completeJob(question.job.id, { status: 'done', answer_md: 'Use [Draw](/item/123).' })
  snap = await chatSnapshot()
  expect(snap.messages.at(-1)?.body).toBe('Use [Draw](/item/123).')
})
it('helper routes reject wrong token (401) and missing env (503)', async () => {
  const endpoints = [heartbeat, claim, helperItems, match, upload, setup, helperChat]
  for (const endpoint of endpoints) expect((await endpoint(request('/api/helper/x', {}))).status).toBe(401)
  for (const endpoint of [steps, complete, helperItem]) expect((await endpoint(request('/api/helper/x', {}), params('missing'))).status).toBe(401)
  vi.stubEnv('VAULT_HELPER_TOKEN', '')
  expect((await claim(helper('jobs/claim'))).status).toBe(503)
})
it('heartbeat -> helper.online true; > 7 minutes -> false', async () => {
  expect(await helperStatus()).toEqual({ online: false, last_seen_at: null })
  expect((await heartbeat(helper('heartbeat', { version: '1', host: 'PC' }))).status).toBe(200)
  expect((await helperStatus()).online).toBe(true)
  await (await getDb()).query("UPDATE helper_status SET last_seen_at = now() - interval '6 minutes'")
  expect((await helperStatus()).online).toBe(true)
  await (await getDb()).query("UPDATE helper_status SET last_seen_at = now() - interval '421 seconds'")
  expect((await helperStatus()).online).toBe(false)
})
it('helper routes: create/claim/steps/complete, list/detail/match, setup code', async () => {
  const turn = await (await helperChat(helper('chat', { text: 'https://example.com' }))).json()
  expect((await (await claim(helper('jobs/claim'))).json()).job.id).toBe(turn.job.id)
  expect((await steps(helper('jobs/x/steps', { steps: [{ label: 'Reading', state: 'active' }] }), params(turn.job.id))).status).toBe(200)
  const result = await complete(helper('jobs/x/complete', { status: 'done', items: [input()] }), params(turn.job.id))
  const { items } = await result.json()
  expect(items).toHaveLength(1)
  expect((await (await helperItems(helper('items?world=saved&kind=skill&q=excalidraw', undefined, 'GET'))).json()).items).toHaveLength(1)
  expect((await (await helperItem(helper('items/x', undefined, 'GET'), params(items[0].id))).json()).item.id).toBe(items[0].id)
  expect((await (await match(helper('match', { keys: ['skill:draw'] }))).json()).items).toHaveLength(1)
  expect((await (await setup(helper('setup-code'))).json()).code).toMatch(/^[A-Z2-9]{4}-[A-Z2-9]{4}$/)
  expect((await upload(new Request(base + '/api/helper/upload', { method: 'POST', headers: { authorization: 'Bearer ' + 'test-helper-secret'.padEnd(32, '-'), 'content-length': String(4*1024*1024+1) } }))).status).toBe(413)
})
it('snapshot has last 50 messages oldest first, and clearing keeps jobs', async () => {
  const cookie = await session()
  for (let i = 0; i < 27; i++) await createChatTurn(`question ${i}`, 'web')
  const snap = await (await snapshot(request('/api/chat', undefined, cookie, 'GET'))).json()
  expect(snap.messages).toHaveLength(50)
  expect(snap.messages[0].body).toBe('question 2')
  expect(snap.jobs).toHaveLength(25)
  await clearChat(request('/api/chat', undefined, cookie, 'DELETE'))
  expect((await chatSnapshot()).messages).toHaveLength(0)
  expect(await (await getDb()).query('SELECT id FROM jobs')).toHaveLength(27)
})
