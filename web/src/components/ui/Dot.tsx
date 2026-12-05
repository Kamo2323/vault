import type { CSSProperties } from 'react'

export type DotTone = 'idle' | 'lit' | 'ok' | 'danger' | 'ink'

/**
 * A status dot. `lit` is the horizon orange: use it only for "new", "today"
 * and live status. `pulse` is the one loop on the site (a job is running); it
 * stops while the tab is hidden and under reduced motion.
 *
 *   <Dot tone="ok" label="helper online" />
 *   <Dot tone="lit" pulse label="Working" />
 */
export function Dot({
  tone = 'idle',
  pulse,
  size,
  label,
  className,
}: {
  tone?: DotTone
  pulse?: boolean
  /** Diameter in px. Default 6. */
  size?: number
  /** Read out by screen readers. Without it the dot is decoration. */
  label?: string
  className?: string
}) {
  return (
    <span
      className={className ? `ui-dot ${className}` : 'ui-dot'}
      data-tone={tone}
      data-pulse={pulse || undefined}
      style={size ? ({ '--dot': `${size}px` } as CSSProperties) : undefined}
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    />
  )
}
