import { decideRequest } from '@/lib/server/auth'
import { route, type IdContext } from '@/lib/server/http'
export const POST = route(async (req, { params }: IdContext) => decideRequest(req, (await params).id, 'approved'))
