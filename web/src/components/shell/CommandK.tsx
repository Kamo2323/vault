'use client'

import { useEffect } from 'react'
import { usePathname, useRouter } from 'next/navigation'

/** Ctrl+K / Cmd+K opens Search from anywhere (and focuses its box if already there). */
export function CommandK() {
  const router = useRouter()
  const path = usePathname()
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() !== 'k' || !(e.metaKey || e.ctrlKey) || e.altKey || e.shiftKey) return
      e.preventDefault()
      if (path === '/search') {
        const box = document.getElementById('search-box') as HTMLInputElement | null
        box?.focus()
        box?.select()
      } else {
        router.push('/search')
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [router, path])
  return null
}
