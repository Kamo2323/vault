import Link from 'next/link'
import type { MouseEventHandler, ReactNode } from 'react'
import { X } from 'lucide-react'

/**
 * A label, tech chip or tag, with an optional count.
 * Plain text by default; a link with `href`; a toggle with `onClick`.
 *
 *   <Tag>TypeScript</Tag>
 *   <Tag href="/saved/images?label=UI" count={2} pressed>UI</Tag>
 *   <Tag tone="lit">New</Tag>
 *   <Tag onRemove={() => drop(label)}>Web design</Tag>
 */
export function Tag({
  children,
  count,
  href,
  scroll,
  onClick,
  pressed,
  size = 'sm',
  tone = 'line',
  icon,
  onRemove,
  removeLabel,
  title,
  className,
}: {
  children: ReactNode
  /** Shown after the text in the quieter tone. */
  count?: number
  href?: string
  /** With href: pass false to keep the scroll position (filters). */
  scroll?: boolean
  onClick?: MouseEventHandler<HTMLButtonElement>
  /** Marks a filter tag as the active one. */
  pressed?: boolean
  /** sm is 26px, md is 30px (filter rows). */
  size?: 'sm' | 'md'
  /** line: hairline only. fill: a dark backing, for use over the painting. lit: "new" and "today" only. */
  tone?: 'line' | 'fill' | 'lit'
  /** A 13px glyph before the text. */
  icon?: ReactNode
  /** Adds a small remove button inside the tag. */
  onRemove?: () => void
  removeLabel?: string
  title?: string
  className?: string
}) {
  const cls = className ? `ui-tag ${className}` : 'ui-tag'
  const body = (
    <>
      {icon}
      <span>{children}</span>
      {count !== undefined && <b className="ui-tag__count">{count}</b>}
    </>
  )
  const data = { 'data-size': size, 'data-tone': tone, title }

  if (href) {
    return (
      <Link href={href} scroll={scroll} className={cls} aria-current={pressed ? 'true' : undefined} {...data}>
        {body}
      </Link>
    )
  }
  if (onClick) {
    return (
      <button type="button" className={cls} onClick={onClick} aria-pressed={pressed ?? undefined} {...data}>
        {body}
      </button>
    )
  }
  return (
    <span className={cls} data-on={pressed || undefined} data-removable={onRemove ? '' : undefined} {...data}>
      {body}
      {onRemove && (
        <button type="button" className="ui-tag__x" onClick={onRemove} aria-label={removeLabel ?? 'Remove'}>
          <X aria-hidden />
        </button>
      )}
    </span>
  )
}
