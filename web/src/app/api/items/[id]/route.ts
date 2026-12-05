import { z } from 'zod'
import { requireApiSession } from '@/lib/server/auth'
import { getItem, updateItem, deleteItem, relatedItems } from '@/lib/server/items'
import { beforeItemDelete } from '@/lib/server/groups'
import { HttpError, ok, route, type IdContext } from '@/lib/server/http'
export const GET = route(async (req, { params }: IdContext) => {
  const session = await requireApiSession(req)
  if (session instanceof Response) return session
  const item = await getItem((await params).id)
  if (!item) throw new HttpError(404, 'Item not found')
  return ok({ item, related: await relatedItems(item) })
})
export const PATCH = route(async (req, { params }: IdContext) => {
  const session = await requireApiSession(req)
  if (session instanceof Response) return session
  const patch = z.object({ note: z.string().max(10000).optional(), tags: z.array(z.string().max(100)).max(100).optional(), title: z.string().trim().min(1).max(300).optional(), tagline: z.string().max(1000).optional(), labels: z.array(z.string().max(100)).max(50).optional() }).strict().parse(await req.json())
  const item = await updateItem((await params).id, patch)
  if (!item) throw new HttpError(404, 'Item not found')
  return ok({ item })
})
export const DELETE = route(async (req, { params }: IdContext) => {
  const session = await requireApiSession(req)
  if (session instanceof Response) return session
  const item = await getItem((await params).id)
  if (!item) throw new HttpError(404, 'Item not found')
  if (item.world === 'mine') throw new HttpError(409, 'Mine items are managed by the helper')
  // A group frees its images; a grouped image leaves its group (and a group left with one dissolves)
  await beforeItemDelete(item)
  await deleteItem(item.id)
  return ok()
})
