'use client'

import { useState } from 'react'
import type { CSSProperties } from 'react'
import type { Kind } from '@/lib/types'
import { KIND_ICON } from '@/components/shell/nav-icons'
import { safeImageSrc } from './safe'

// Night fields for generated covers: two soft lights in the cool colours of
// the dusk sky over a near-black base. No orange: that colour is kept for
// "new", "today" and live status.
const FIELDS: [string, string, string][] = [
  ['rgb(72 92 168 / 0.4)', 'rgb(34 44 96 / 0.42)', '#0a0c15'], // night
  ['rgb(122 78 150 / 0.34)', 'rgb(58 38 92 / 0.38)', '#0d0b15'], // plum
  ['rgb(70 108 136 / 0.34)', 'rgb(34 54 78 / 0.38)', '#090d12'], // slate
  ['rgb(150 88 118 / 0.28)', 'rgb(72 46 86 / 0.36)', '#0f0b13'], // rose
  ['rgb(96 106 132 / 0.32)', 'rgb(46 52 72 / 0.36)', '#0b0d12'], // steel
  ['rgb(56 112 122 / 0.28)', 'rgb(28 58 74 / 0.36)', '#090e10'], // tide
  ['rgb(94 80 164 / 0.34)', 'rgb(44 40 100 / 0.38)', '#0b0a16'], // iris
  ['rgb(110 96 120 / 0.3)', 'rgb(52 48 70 / 0.36)', '#0c0b10'], // ash
]

function hash(s: string) {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

export function fieldStyle(seed: string): CSSProperties {
  const h = hash(seed)
  const [a, b, base] = FIELDS[h % FIELDS.length]
  const x1 = 55 + ((h >> 3) % 35)
  const y1 = 15 + ((h >> 7) % 35)
  const x2 = 8 + ((h >> 11) % 30)
  const y2 = 70 + ((h >> 15) % 28)
  return {
    ['--gen-bg' as string]: `radial-gradient(70% 90% at ${x1}% ${y1}%, ${a}, transparent 70%), radial-gradient(60% 80% at ${x2}% ${y2}%, ${b}, transparent 70%), ${base}`,
    ['--gen-x' as string]: `${x1}%`,
    ['--gen-y' as string]: `${y1}%`,
  }
}

export type CoverVariant = 'card' | 'tile' | 'banner' | 'field'

/**
 * The cover an item gets when it has no image: a night field seeded by the
 * item, so a skill always gets the same one. `card` and `banner` carry the
 * kind's glyph and the title (sized from the cover's own width), `tile` the
 * glyph alone, `field` nothing.
 */
export function GeneratedCover({ title, kind, seed, variant = 'card' }: { title: string; kind: Kind; seed: string; variant?: CoverVariant }) {
  const Icon = KIND_ICON[kind]
  return (
    <div className={`gen gen--${variant}`} style={fieldStyle(seed)} aria-hidden>
      {variant === 'field' ? null : variant === 'tile' ? (
        <Icon className="gen__glyph" />
      ) : (
        <>
          <Icon className="gen__kind" />
          {title && <span className="gen__title">{title}</span>}
        </>
      )}
    </div>
  )
}

/** An item's cover: its image when it has one (falling back if it fails to load), else a generated cover. */
export function Cover({
  src,
  alt,
  title,
  kind,
  seed,
  variant = 'card',
  className,
  eager,
}: {
  src: string | null
  alt?: string
  title: string
  kind: Kind
  seed: string
  variant?: CoverVariant
  className?: string
  eager?: boolean
}) {
  const [failed, setFailed] = useState(false)
  const safe = safeImageSrc(src)
  return (
    <div className={`cover${className ? ` ${className}` : ''}`}>
      {safe && !failed ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={safe} alt={alt || title} loading={eager ? 'eager' : 'lazy'} decoding="async" onError={() => setFailed(true)} />
      ) : (
        <GeneratedCover title={title} kind={kind} seed={seed} variant={variant} />
      )}
    </div>
  )
}
