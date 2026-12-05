import { z } from 'zod'
import { setSteps, stepsSchema } from '@/lib/server/jobs'
import { helperRoute } from '@/lib/server/helper-auth'
import { ok, type IdContext } from '@/lib/server/http'
export const POST = helperRoute(async (req, { params }: IdContext) => {
  const { steps } = z.object({ steps: stepsSchema }).parse(await req.json())
  await setSteps((await params).id, steps)
  return ok()
})
