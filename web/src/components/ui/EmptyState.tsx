import type { ReactNode } from 'react'
import { ArrowRight } from 'lucide-react'
import { Button } from './Button'

/**
 * What a page shows when it has nothing yet: what the page is for, what to do,
 * and one action.
 *
 *   <EmptyState icon={<Bookmark />} title="Nothing saved yet" action={{ href: '/chat', label: 'Open the chat' }}>
 *     Send a link in the chat and it lands here.
 *   </EmptyState>
 */
export function EmptyState({
  icon,
  title,
  children,
  action,
  className,
}: {
  /** A 16px Lucide glyph. */
  icon?: ReactNode
  title: ReactNode
  /** One or two plain sentences. */
  children?: ReactNode
  /** The one thing to do next: a link as `{ href, label }`, or any node (a `<Button>`). */
  action?: { href: string; label: string } | ReactNode
  className?: string
}) {
  const isLink = (a: unknown): a is { href: string; label: string } => typeof a === 'object' && a !== null && 'href' in a && 'label' in a
  return (
    <div className={className ? `ui-empty ${className}` : 'ui-empty'}>
      {icon && (
        <span className="ui-empty__icon" aria-hidden>
          {icon}
        </span>
      )}
      <h3 className="ui-empty__title">{title}</h3>
      {children && <p className="ui-empty__text">{children}</p>}
      {action ? (
        <div className="ui-empty__action">
          {isLink(action) ? (
            <Button variant="ghost" href={action.href} icon={ArrowRight}>
              {action.label}
            </Button>
          ) : (
            action
          )}
        </div>
      ) : null}
    </div>
  )
}
