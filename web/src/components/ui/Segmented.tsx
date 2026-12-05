import Link from 'next/link'
import type { ReactNode } from 'react'

export type SegmentedItem = {
  value: string
  /** The text. With `iconOnly` it becomes the accessible name. */
  label: string
  count?: number
  /** A 16px glyph before the text. */
  icon?: ReactNode
  /** Show the glyph alone (a grid / list toggle). */
  iconOnly?: boolean
  /** Make this segment a link: the choice lives in the URL. */
  href?: string
}

/**
 * A row of choices where one is on; the active segment sits on a lighter step.
 * Give the items `href` for a filter that lives in the URL (works from a Server
 * Component), or pass `onChange` from a Client Component. The row scrolls
 * sideways when it is longer than its space.
 *
 *   <Segmented label="Filter by label" value={active ?? ''} items={[
 *     { value: '', label: 'All', count: 12, href: '/saved/images' },
 *     { value: 'UI', label: 'UI', count: 2, href: '/saved/images?label=UI' },
 *   ]} />
 */
export function Segmented({
  items,
  value,
  onChange,
  label,
  scroll = false,
  className,
}: {
  items: SegmentedItem[]
  /** The `value` of the segment that is on. */
  value: string
  onChange?: (value: string) => void
  /** Names the group for screen readers. */
  label: string
  /** With href items: scroll to the top on change. Default false. */
  scroll?: boolean
  className?: string
}) {
  return (
    <div className={className ? `ui-seg ${className}` : 'ui-seg'} role="group" aria-label={label}>
      {items.map((item) => {
        const on = item.value === value
        const body = (
          <>
            {item.icon}
            {!item.iconOnly && <span>{item.label}</span>}
            {item.count !== undefined && <b className="ui-seg__count">{item.count}</b>}
          </>
        )
        const shared = {
          className: 'ui-seg__item',
          'data-on': on || undefined,
          'data-icon-only': item.iconOnly || undefined,
          'aria-label': item.iconOnly ? item.label : undefined,
          title: item.iconOnly ? item.label : undefined,
        }
        return item.href ? (
          <Link key={item.value} href={item.href} scroll={scroll} aria-current={on ? 'true' : undefined} {...shared}>
            {body}
          </Link>
        ) : (
          <button key={item.value} type="button" aria-pressed={on} onClick={onChange ? () => onChange(item.value) : undefined} {...shared}>
            {body}
          </button>
        )
      })}
    </div>
  )
}
