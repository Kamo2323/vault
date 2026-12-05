import type { ElementType, HTMLAttributes, ReactNode, Ref } from 'react'

/**
 * A frosted panel with a hairline edge. Glass is only for something that sits
 * over the painting or floats above the page: the top bar, menus, the hero
 * panel, the image viewer, the chat, the sign-in card, the Mine cards on Home.
 * A tile on the plain page is `--surface` with a `--line-2` border instead.
 * The same look is available as the `.glass` class.
 *
 *   <Glass as="section" className="hero-panel">...</Glass>
 *   <Glass dense>...</Glass>   (a panel that can end up over anything)
 */
export function Glass({
  as: As = 'div',
  dense,
  flat,
  className,
  children,
  ref,
  ...rest
}: {
  /** The element to render. Default div. */
  as?: ElementType
  /** A more opaque fill, for a panel that can float over images or text. */
  dense?: boolean
  /** No drop shadow (a docked panel). */
  flat?: boolean
  className?: string
  children?: ReactNode
  ref?: Ref<HTMLElement>
} & Omit<HTMLAttributes<HTMLElement>, 'className' | 'children'>) {
  const cls = ['glass', dense && 'glass--dense', flat && 'glass--flat', className].filter(Boolean).join(' ')
  return (
    <As className={cls} ref={ref} {...rest}>
      {children}
    </As>
  )
}
