import { helperRoute } from '@/lib/server/helper-auth'
import { ok } from '@/lib/server/http'
import { getNotebook } from '@/lib/server/notebook'
export const GET = helperRoute(async () => ok({ notebook: await getNotebook() }))
