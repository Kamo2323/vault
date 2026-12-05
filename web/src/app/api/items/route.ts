import { requireApiSession } from '@/lib/server/auth'
import { listItems } from '@/lib/server/items'
import { listQuery, ok, route } from '@/lib/server/http'
export const GET = route(async req => {
  const session = await requireApiSession(req)
  if (session instanceof Response) return session
  return ok({ items: await listItems(listQuery(req)) })
})
