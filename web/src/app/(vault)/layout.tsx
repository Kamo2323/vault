import { cookies } from 'next/headers'
import { requireSession } from '@/lib/server/auth'
import { getCounts } from '@/lib/server/items'
import { Shell } from '@/components/shell/Shell'

export const dynamic = 'force-dynamic'

export default async function VaultLayout({ children }: { children: React.ReactNode }) {
  await requireSession()
  const [counts, jar] = await Promise.all([getCounts(), cookies()])
  // The chat is closed unless he left it open
  const chatOpen = jar.get('vault_chat')?.value === 'open'
  return (
    <Shell counts={counts} chatOpen={chatOpen}>
      {children}
    </Shell>
  )
}
