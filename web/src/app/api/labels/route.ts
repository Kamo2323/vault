import { z } from 'zod'
import { requireApiSession } from '@/lib/server/auth'
import { listLabels } from '@/lib/server/items'
import { ok, route } from '@/lib/server/http'
import { KINDS } from '@/lib/types'
export const GET = route(async req => {
  const session = await requireApiSession(req)
  if (session instanceof Response) return session
  const { world, kind } = z.object({ world: z.enum(['mine', 'saved']).default('saved'), kind: z.enum(KINDS as [string, ...string[]]) }).parse(Object.fromEntries(new URL(req.url).searchParams))
  return ok({ labels: await listLabels(world, kind as (typeof KINDS)[number]) })
})
