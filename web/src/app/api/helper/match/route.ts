import { z } from 'zod'
import { findByMatchKeys } from '@/lib/server/items'
import { helperRoute } from '@/lib/server/helper-auth'
import { ok } from '@/lib/server/http'
export const POST = helperRoute(async req => {
  const { keys } = z.object({ keys: z.array(z.string().max(4000)).max(500) }).parse(await req.json())
  return ok({ items: await findByMatchKeys(keys) })
})
