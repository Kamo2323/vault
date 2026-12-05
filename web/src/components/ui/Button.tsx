import Link from 'next/link'
import type { AnchorHTMLAttributes, ButtonHTMLAttributes, ReactNode, Ref } from 'react'
import { ArrowRight, ArrowUpRight, ChevronRight, type LucideIcon } from 'lucide-react'
import { Dot } from './Dot'

export type ButtonVariant = 'solid' | 'ghost' | 'quiet' | 'icon' | 'danger'
export type ButtonSize = 'md' | 'lg'

type Common = {
  /**
   * solid: white with a dark arrow cell (the signature; one per view).
   * ghost: hairline box with a pale cell. quiet: text and a glyph, no box.
   * icon: a 32px square holding one glyph (give it an aria-label).
   * danger: ghost with the danger colour.
   */
  variant?: ButtonVariant
  /** md is 36px. lg is 48px and is for the Home hero only. */
  size?: ButtonSize
  /** The 16px glyph. Default ArrowUpRight (quiet: ArrowRight). Pass null for no glyph. */
  icon?: LucideIcon | null
  /** quiet only: put the glyph before the label. */
  iconSide?: 'start' | 'end'
  /** A second glyph the first one gives way to while `swapped` is true (Copy to Check). */
  swapIcon?: LucideIcon
  swapped?: boolean
  /** How the glyph moves on hover. Worked out from the icon when left unset. */
  nudge?: 'diag' | 'right' | 'none'
  /** Shows the running dot in the cell and blocks clicks. */
  busy?: boolean
  /** quiet only: danger colour, for "Remove". */
  tone?: 'danger'
  /** icon only: draw it as switched on. */
  on?: boolean
  /** Fill the row. */
  block?: boolean
  className?: string
  children?: ReactNode
  ref?: Ref<HTMLButtonElement | HTMLAnchorElement>
}

type AsButton = Common & Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children' | 'className'> & { href?: undefined }
type AsLink = Common &
  Omit<AnchorHTMLAttributes<HTMLAnchorElement>, 'children' | 'className' | 'href'> & {
    /** A path inside the vault uses the router; anything else opens in a new tab. */
    href: string
    scroll?: boolean
    prefetch?: boolean
  }

export type ButtonProps = AsButton | AsLink

function nudgeFor(icon: LucideIcon | null): 'diag' | 'right' | 'none' {
  if (icon === ArrowUpRight) return 'diag'
  if (icon === ArrowRight || icon === ChevronRight) return 'right'
  return 'none'
}

/**
 * The Dusk button. As a `<button>` by default; give it `href` and it is a link.
 *
 *   <Button icon={Plus} onClick={add}>Add to vault</Button>
 *   <Button variant="ghost" href="/saved" icon={ArrowRight}>All saved</Button>
 *   <Button variant="icon" icon={X} aria-label="Close" onClick={close} />
 *   <Button variant="ghost" icon={Copy} swapIcon={Check} swapped={copied}>Copy for Claude</Button>
 */
export function Button(props: ButtonProps) {
  const {
    variant = 'solid',
    size = 'md',
    icon,
    iconSide = 'end',
    swapIcon: Swap,
    swapped,
    nudge,
    busy,
    tone,
    on,
    block,
    className,
    children,
    ref,
    ...rest
  } = props

  const Glyph = icon === undefined ? (variant === 'quiet' ? ArrowRight : ArrowUpRight) : icon
  const boxed = variant === 'solid' || variant === 'ghost' || variant === 'danger'

  const glyphs = Glyph && (
    <>
      <Glyph className="ui-btn__glyph" aria-hidden />
      {Swap && <Swap className="ui-btn__glyph ui-btn__glyph--swap" aria-hidden />}
    </>
  )
  const mark = busy ? <Dot tone={variant === 'solid' ? 'ink' : 'lit'} pulse /> : glyphs

  const inner =
    variant === 'icon' ? (
      <span className="ui-btn__stack">{mark}</span>
    ) : boxed ? (
      <>
        <span className="ui-btn__label">{children}</span>
        {mark && <span className="ui-btn__cell">{mark}</span>}
      </>
    ) : (
      <>
        {iconSide === 'start' && mark && <span className="ui-btn__stack">{mark}</span>}
        <span className="ui-btn__label">{children}</span>
        {iconSide === 'end' && mark && <span className="ui-btn__stack">{mark}</span>}
      </>
    )

  const shared = {
    className: className ? `ui-btn ${className}` : 'ui-btn',
    'data-variant': variant,
    'data-size': size,
    'data-nudge': nudge ?? nudgeFor(Glyph),
    'data-tone': tone,
    'data-on': on || undefined,
    'data-block': block || undefined,
    'data-bare': (boxed && !mark) || undefined,
    'data-busy': busy || undefined,
    'data-swapped': swapped || undefined,
    'aria-busy': busy || undefined,
  }

  if (typeof rest.href === 'string') {
    const { href, scroll, prefetch, ...anchor } = rest as Omit<AsLink, keyof Common>
    if (href.startsWith('/') || href.startsWith('#') || href.startsWith('?')) {
      return (
        <Link href={href} scroll={scroll} prefetch={prefetch} ref={ref as Ref<HTMLAnchorElement>} {...anchor} {...shared}>
          {inner}
        </Link>
      )
    }
    return (
      <a href={href} target="_blank" rel="noreferrer" ref={ref as Ref<HTMLAnchorElement>} {...anchor} {...shared}>
        {inner}
      </a>
    )
  }

  const { type = 'button', ...button } = rest as Omit<AsButton, keyof Common>
  return (
    // Busy means disabled: a second press, or Enter in its form, must not send the action twice
    <button type={type} ref={ref as Ref<HTMLButtonElement>} {...button} {...shared} disabled={button.disabled || busy || undefined}>
      {inner}
    </button>
  )
}
