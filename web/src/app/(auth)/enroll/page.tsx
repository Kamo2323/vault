import { redirect } from 'next/navigation'
import { signInEnabled } from '@/lib/server/access'
import { AuthStage } from '@/components/auth/AuthStage'
import { EnrollView } from '@/components/auth/EnrollView'

export const metadata = { title: 'Set up' }

export default function EnrollPage() {
  // Sign-in off: there is nothing to sign in to
  if (!signInEnabled()) redirect('/')
  return (
    <AuthStage>
      <EnrollView />
    </AuthStage>
  )
}
