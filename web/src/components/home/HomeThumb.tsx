'use client'

import { useEffect, useRef, useState } from 'react'
import type { Kind } from '@/lib/types'
import { KIND_ICON } from '@/components/shell/nav-icons'

/**
 * A saved item's picture on Home: its image when it has one, and a quiet
 * generated cover (the kind's glyph and the item's one line) when it has none or the
 * image fails to load. Decorative: the caption or link beside it names it.
 */
export function HomeThumb({ src, text, kind, tall, eager }: { src: string | null; text: string; kind: Kind; tall?: boolean; eager?: boolean }) {
  const [failed, setFailed] = useState(false)
  const img = useRef<HTMLImageElement>(null)

  // An image that failed before the page woke up never fires onError
  useEffect(() => {
    const el = img.current
    if (el && el.complete && el.naturalWidth === 0) setFailed(true)
  }, [])

  if (src && !failed) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img ref={img} className="thumb home-thumb" src={src} alt="" loading={eager ? 'eager' : 'lazy'} decoding="async" data-tall={tall || undefined} onError={() => setFailed(true)} />
    )
  }
  const Icon = KIND_ICON[kind]
  return (
    <span className="home-thumb home-thumb--gen" aria-hidden>
      <Icon />
      <span>{text}</span>
    </span>
  )
}
