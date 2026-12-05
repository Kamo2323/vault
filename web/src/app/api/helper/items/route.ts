import { listItems } from '@/lib/server/items'
import { helperRoute } from '@/lib/server/helper-auth'
import { listQuery, ok } from '@/lib/server/http'
export const GET = helperRoute(async req => ok({ items: await listItems(listQuery(req)) }))
