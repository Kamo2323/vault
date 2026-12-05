'use client'

import { useEffect, useRef, useState } from 'react'
import { Check, Copy } from 'lucide-react'
import { copyText } from '@/lib/client/api'
import { Button } from '@/components/ui'
import { MS } from '@/components/motion/tokens'

/**
 * Copies `text` and confirms on itself: the copy glyph gives way to a tick for
 * 1.6s, then comes back. The label stays put, so nothing beside it moves.
 *
 * `fill` is the solid white button (one per card or view), `ghost` the hairline
 * one, `quiet` text and a glyph. `iconOnly` is the 32px square that sits on
 * cards. The button carries `data-copied` while the tick shows.
 */
export function CopyButton({
  text,
  label,
  copiedLabel = 'Copied',
  size = 'sm',
  variant = 'fill',
  iconOnly = false,
  className,
  title,
}: {
  text: string
  label: string
  copiedLabel?: string
  /** sm and md are the same 36px button; lg is 48px. */
  size?: 'sm' | 'md' | 'lg'
  variant?: 'fill' | 'ghost' | 'quiet'
  /** Kept for callers: both draw the copy glyph now. */
  icon?: 'copy' | 'claude'
  iconOnly?: boolean
  className?: string
  title?: string
}) {
  const [copied, setCopied] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current)
    },
    [],
  )

  const shared = {
    icon: Copy,
    swapIcon: Check,
    swapped: copied,
    className,
    'data-copied': copied || undefined,
    onClick: async (e: React.MouseEvent) => {
      // Cards are links: the button must not follow them
      e.preventDefault()
      e.stopPropagation()
      const ok = await copyText(text)
      if (!ok) return
      setCopied(true)
      if (timer.current) clearTimeout(timer.current)
      timer.current = setTimeout(() => setCopied(false), MS.copied)
    },
  }

  if (iconOnly) {
    return <Button variant="icon" title={title ?? label} aria-label={copied ? copiedLabel : label} {...shared} />
  }
  return (
    <Button variant={variant === 'fill' ? 'solid' : variant} size={size === 'lg' ? 'lg' : 'md'} title={title} {...shared}>
      {label}
      <span className="sr-only" aria-live="polite">
        {copied ? copiedLabel : ''}
      </span>
    </Button>
  )
}
