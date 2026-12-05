import { z } from 'zod'
import { getDb } from '@/lib/server/db'
import { helperRoute } from '@/lib/server/helper-auth'
import { ok } from '@/lib/server/http'
export const POST = helperRoute(async req => {
  const { version, host } = z.object({ version: z.string().max(200), host: z.string().max(200) }).parse(await req.json())
  await (await getDb()).query('INSERT INTO helper_status (id,last_seen_at,version,host) VALUES (1,now(),$1,$2) ON CONFLICT (id) DO UPDATE SET last_seen_at=now(), version=$1, host=$2', [version, host])
  return ok()
})
