import { z } from 'zod'
import { requireApiSession } from '@/lib/server/auth'
import { createChatTurn, createNoteTurn, chatSnapshot } from '@/lib/server/chat'
import { noteText } from '@/lib/server/notebook'
import { getDb } from '@/lib/server/db'
import { ok, route } from '@/lib/server/http'
export const GET = route(async req => {
  const session = await requireApiSession(req)
  return session instanceof Response ? session : ok(await chatSnapshot())
})
export const POST = route(async req => {
  const session = await requireApiSession(req)
  if (session instanceof Response) return session
  const { text } = z.object({ text: z.string().trim().min(1).max(2000) }).parse(await req.json())
  // note: ... goes straight into the notebook, no job
  if (noteText(text) !== null) return ok(await createNoteTurn(text))
  return ok(await createChatTurn(text, 'web'))
})
export const DELETE = route(async req => {
  const session = await requireApiSession(req)
  if (session instanceof Response) return session
  await (await getDb()).query('DELETE FROM messages')
  return ok()
})
