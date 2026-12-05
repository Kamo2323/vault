import { registerVerify } from '@/lib/server/auth'
import { route } from '@/lib/server/http'
export const POST = route(req => registerVerify(req, 'request'))
