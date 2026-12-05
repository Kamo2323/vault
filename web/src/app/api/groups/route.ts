import { requireApiSession } from '@/lib/server/auth'
import { createGroup, createGroupSchema } from '@/lib/server/groups'
import { ok, route } from '@/lib/server/http'
export const POST = route(async req => {
  const session = await requireApiSession(req)
  if (session instanceof Response) return session
  return ok({ item: await createGroup(createGroupSchema.parse(await req.json())) })
})
