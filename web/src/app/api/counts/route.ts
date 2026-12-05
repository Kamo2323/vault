import { requireApiSession } from '@/lib/server/auth'
import { getCounts } from '@/lib/server/items'
import { ok, route } from '@/lib/server/http'
export const GET = route(async req => {
  const session = await requireApiSession(req)
  return session instanceof Response ? session : ok(await getCounts())
})
