import { redirect } from 'next/navigation'
import { signInEnabled } from '@/lib/server/access'
import { Suspense } from 'react'
import { AuthStage } from '@/components/auth/AuthStage'
import { LoginView } from '@/components/auth/LoginView'

export const metadata = { title: 'Sign in' }

export default function LoginPage() {
  // Sign-in off: there is nothing to sign in to
  if (!signInEnabled()) redirect('/')
  return (
    <AuthStage>
      <Suspense>
        <LoginView />
      </Suspense>
    </AuthStage>
  )
}
