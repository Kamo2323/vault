import { z } from 'zod'
import { verifyApiKey } from '@/lib/server/auth'
import { createChatTurn, createNoteTurn } from '@/lib/server/chat'
import { noteText } from '@/lib/server/notebook'
import { firstUrl } from '@/lib/shared/match-keys'
import { HttpError, ok, route } from '@/lib/server/http'
export const POST = route(async req => {
  const bearer = req.headers.get('authorization')?.match(/^Bearer (\S+)$/i)?.[1] ?? ''
  if (!await verifyApiKey(bearer)) throw new HttpError(401, 'Valid share key required')
  const contentType = req.headers.get('content-type') ?? ''
  let input: unknown
  if (contentType.includes('application/json')) input = await req.json()
  else if (contentType.includes('form')) input = Object.fromEntries(await req.formData())
  else input = { text: await req.text() }
  const { url, text, note } = z.object({ url: z.string().max(2000).optional(), text: z.string().max(2000).optional(), note: z.string().max(2000).optional() }).parse(input)
  const fullText = [url || text, note].filter(Boolean).join('\n')
  // A shared note ('note: ...') needs no link
  if (noteText(fullText) !== null) {
    await createNoteTurn(fullText)
    return ok({ ok: true, note: true })
  }
  if (!firstUrl(fullText)) throw new HttpError(400, 'Send a link to save')
  const turn = await createChatTurn(fullText, 'shortcut')
  return ok({ ok: true, jobId: turn.job.id })
})
