import { renameCredential, removeCredential } from '@/lib/server/auth'
import { route, type IdContext } from '@/lib/server/http'
export const PATCH = route(async (req, { params }: IdContext) => renameCredential(req, (await params).id))
export const DELETE = route(async (req, { params }: IdContext) => removeCredential(req, (await params).id))
