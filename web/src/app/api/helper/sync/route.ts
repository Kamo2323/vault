import { syncMine, syncSchema } from '@/lib/server/sync'
import { helperRoute } from '@/lib/server/helper-auth'
import { limitedJson, ok } from '@/lib/server/http'
export const maxDuration = 60
export const POST = helperRoute(async req => {
  const { kind, items, allowEmpty } = syncSchema.parse(await limitedJson(req))
  return ok(await syncMine(kind, items, allowEmpty))
})
