import type { ReactNode } from 'react'
import { KIND_LABEL, type Kind } from '@/lib/types'
import { KIND_ICON } from '@/components/shell/nav-icons'

/**
 * The head of anything that stands for a kind: its icon, its name, its count.
 * Pass `kind` and the icon and name come from the vault's own tables, or pass
 * `icon` and `name` yourself (the Notebook is a page, not a kind).
 *
 *   <KindHead kind="image" count={12} />
 *   <KindHead icon={<NotebookPen />} name="Notebook" />
 *   <KindHead kind="reel" count={0} />        (empty: drawn quietly)
 */
export function KindHead({
  kind,
  icon,
  name,
  count,
  size = 'md',
  as: As = 'div',
  className,
}: {
  kind?: Kind
  /** Overrides the kind's icon. A 16px Lucide glyph. */
  icon?: ReactNode
  /** Overrides the kind's name. */
  name?: ReactNode
  /** Right-aligned. A count of 0 draws the whole head in the quiet tone. Leave out for no count. */
  count?: number | string
  /** md: 15px name and a 28px light count (tiles). sm: 14px name and a 12.5px count (menus, rows). */
  size?: 'md' | 'sm'
  /** The element to render: 'h2', 'h3', 'div'. Default div. */
  as?: 'div' | 'h2' | 'h3' | 'span'
  className?: string
}) {
  const Icon = kind ? KIND_ICON[kind] : null
  return (
    <As className={className ? `ui-kindhead ${className}` : 'ui-kindhead'} data-size={size} data-empty={count === 0 || undefined}>
      {icon ?? (Icon && <Icon aria-hidden />)}
      <span className="ui-kindhead__name">{name ?? (kind ? KIND_LABEL[kind].many : null)}</span>
      {count !== undefined && <span className="ui-kindhead__count">{count}</span>}
    </As>
  )
}
