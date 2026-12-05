'use client'

import { useEffect, type ReactNode } from 'react'
import { MotionConfig } from 'motion/react'
import { T } from './tokens'

/**
 * Wraps the whole app once (in the root layout). Every `motion` component
 * below it honours the system's "reduce motion" setting: transform and layout
 * animations are switched off, opacity and colour fades stay. It also sets the
 * site's default transition (220ms, ease-out), and marks the document while
 * the tab is hidden so the one looping animation (the job-running dot) stops.
 */
export function MotionProvider({ children }: { children: ReactNode }) {
  useEffect(() => {
    const mark = () => document.documentElement.toggleAttribute('data-tab-hidden', document.hidden)
    mark()
    document.addEventListener('visibilitychange', mark)
    return () => document.removeEventListener('visibilitychange', mark)
  }, [])
  return (
    <MotionConfig reducedMotion="user" transition={T.base}>
      {children}
    </MotionConfig>
  )
}
