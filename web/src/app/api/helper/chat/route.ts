import { z } from 'zod'
import { createChatTurn } from '@/lib/server/chat'
import { helperRoute } from '@/lib/server/helper-auth'
import { ok } from '@/lib/server/http'
export const POST = helperRoute(async req => {
  const { text } = z.object({ text: z.string().trim().min(1).max(2000) }).parse(await req.json())
  return ok(await createChatTurn(text, 'web'))
})
