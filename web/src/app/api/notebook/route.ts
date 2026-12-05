import { requireApiSession } from '@/lib/server/auth'
import { limitedJson, ok, route } from '@/lib/server/http'
import { getNotebook, NotebookConflict, saveNotebook, saveNotebookSchema } from '@/lib/server/notebook'
export const GET = route(async req => {
  const session = await requireApiSession(req)
  return session instanceof Response ? session : ok({ notebook: await getNotebook() })
})
/** Save from the version the page started from. A stale version gets 409 and the newer text is kept. */
export const PUT = route(async req => {
  const session = await requireApiSession(req)
  if (session instanceof Response) return session
  const { body_md, version } = saveNotebookSchema.parse(await limitedJson(req))
  try {
    return ok({ notebook: await saveNotebook(body_md, version) })
  } catch (e) {
    if (e instanceof NotebookConflict) return Response.json({ error: e.message, notebook: e.current }, { status: 409 })
    throw e
  }
})
