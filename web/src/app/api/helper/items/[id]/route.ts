import { getItem } from '@/lib/server/items'
import { helperRoute } from '@/lib/server/helper-auth'
import { HttpError, ok, type IdContext } from '@/lib/server/http'
export const GET = helperRoute(async (req, { params }: IdContext) => {
  const item = await getItem((await params).id)
  if (!item) throw new HttpError(404, 'Item not found')
  return ok({ item })
})
