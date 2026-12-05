import { requireApiSession } from '@/lib/server/auth'
import { localFile } from '@/lib/server/storage'
import { route } from '@/lib/server/http'
export const GET = route(async (req, { params }: { params: Promise<{ path: string[] }> }) => {
  const session = await requireApiSession(req)
  return session instanceof Response ? session : localFile((await params).path)
})
