import { revokeKey } from '@/lib/server/auth'
import { route, type IdContext } from '@/lib/server/http'
export const DELETE = route(async (req, { params }: IdContext) => revokeKey(req, (await params).id))
