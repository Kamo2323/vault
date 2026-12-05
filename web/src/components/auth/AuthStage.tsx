import type { ReactNode } from 'react'
import { DuskArt } from '@/components/art/DuskArt'
import { Glass } from '@/components/ui'

/**
 * The frame of every page outside the signed-in shell (sign in, set up, not
 * found): the painting, full-bleed, with the content centred over its sky.
 */
export function AuthStage({ children }: { children: ReactNode }) {
  return (
    <main className="auth">
      <DuskArt variant="auth" />
      {children}
    </main>
  )
}

/**
 * The glass card on the sign-in pages. `title` is the headline (the wordmark on
 * sign-in); `dim` is its second tone.
 */
export function AuthCard({ title, dim, children }: { title: ReactNode; dim?: ReactNode; children: ReactNode }) {
  return (
    <Glass className="auth__card">
      <h1 className="auth__title">
        {title}
        {dim ? (
          <>
            {' '}
            <span className="dim">{dim}</span>
          </>
        ) : null}
      </h1>
      {children}
    </Glass>
  )
}
