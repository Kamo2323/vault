import { createRequest, pollRequest } from '@/lib/server/auth'
import { route } from '@/lib/server/http'
export const POST = route(createRequest)
export const GET = route(pollRequest)
