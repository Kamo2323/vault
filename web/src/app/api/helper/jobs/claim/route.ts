import { claimJob } from '@/lib/server/jobs'
import { helperRoute } from '@/lib/server/helper-auth'
import { ok } from '@/lib/server/http'
export const POST = helperRoute(async () => ok({ job: await claimJob() }))
