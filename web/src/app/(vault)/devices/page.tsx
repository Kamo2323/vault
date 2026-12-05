import { notFound } from 'next/navigation'
import { requireSession } from '@/lib/server/auth'
import { signInEnabled } from '@/lib/server/access'
import { PageHeader } from '@/components/ui'
import { DevicesManager } from '@/components/devices/DevicesManager'

export const metadata = { title: 'Devices' }

export default async function DevicesPage() {
  // Approving more devices only means something with sign-in on
  if (!signInEnabled()) notFound()
  await requireSession()
  return (
    <div className="wrap dv-page">
      <PageHeader title="Devices" dim="that can open the vault." sub="Sessions last 30 days; removing a device signs it out everywhere." />
      <DevicesManager />
    </div>
  )
}
