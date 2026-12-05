import { mintSetupCode } from '@/lib/server/auth'
import { helperRoute } from '@/lib/server/helper-auth'
import { ok } from '@/lib/server/http'
export const POST = helperRoute(async () => ok(await mintSetupCode()))
