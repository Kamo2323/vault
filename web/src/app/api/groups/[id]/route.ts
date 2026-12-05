import { requireApiSession } from '@/lib/server/auth'
import { dissolveGroup, patchGroupSchema, updateGroup } from '@/lib/server/groups'
import { ok, route, type IdContext } from '@/lib/server/http'
export const PATCH = route(async (req, { params }: IdContext) => {
  const session = await requireApiSession(req)
  if (session instanceof Response) return session
  const item = await updateGroup((await params).id, patchGroupSchema.parse(await req.json()))
  // null: too few images were left, so the group dissolved and the images are back on the grid
  return ok({ item, dissolved: item === null })
})
/** Undo the group. The images stay. */
export const DELETE = route(async (req, { params }: IdContext) => {
  const session = await requireApiSession(req)
  if (session instanceof Response) return session
  await dissolveGroup((await params).id)
  return ok()
})
