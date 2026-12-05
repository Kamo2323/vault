'use client'

import { useLayoutEffect, useRef, type ReactNode } from 'react'
import { usePathname } from 'next/navigation'
import { EASE_CSS, MS, prefersReducedMotion } from './tokens'

/**
 * Wraps the page content (never the top bar). When the route changes, the new
 * page fades in over 160ms. The first load does not fade, a change of only the
 * query string does not fade (so opening the image viewer with ?view= is
 * still), and the content is fully visible if the script never runs.
 */
export function PageFade({ children, className = 'page' }: { children: ReactNode; className?: string }) {
  const path = usePathname()
  const el = useRef<HTMLDivElement>(null)
  const shown = useRef(path)

  useLayoutEffect(() => {
    if (shown.current === path) return
    shown.current = path
    const node = el.current
    if (!node || typeof node.animate !== 'function') return
    const fade = node.animate([{ opacity: 0 }, { opacity: 1 }], {
      duration: prefersReducedMotion() ? MS.reduced : MS.page,
      easing: EASE_CSS.out,
    })
    return () => fade.cancel()
  }, [path])

  return (
    <div ref={el} className={className}>
      {children}
    </div>
  )
}
