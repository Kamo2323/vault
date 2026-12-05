import { completeJob, completionSchema } from '@/lib/server/jobs'
import { helperRoute } from '@/lib/server/helper-auth'
import { limitedJson, ok, type IdContext } from '@/lib/server/http'
export const maxDuration = 60
export const POST = helperRoute(async (req, { params }: IdContext) => {
  const input = completionSchema.parse(await limitedJson(req))
  return ok({ items: await completeJob((await params).id, input) })
})
