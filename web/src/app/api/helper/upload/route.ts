import { saveFile, MAX_UPLOAD } from '@/lib/server/storage'
import { helperRoute } from '@/lib/server/helper-auth'
import { limitedBytes, ok } from '@/lib/server/http'
export const maxDuration = 60
export const POST = helperRoute(async req => {
  const query = new URL(req.url).searchParams
  const bytes = await limitedBytes(req, MAX_UPLOAD)
  return ok({ url: await saveFile(query.get('name') || 'upload', query.get('contentType') || req.headers.get('content-type') || 'application/octet-stream', bytes) })
})
