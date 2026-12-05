import type { ReactNode } from 'react'
import type { Item } from '@/lib/types'
import { EmptyState as UiEmptyState, PageHeader as UiPageHeader, Tag } from '@/components/ui'
import { sourceLabel } from './format'
import { creditOf } from './safe'

// The small shared pieces the pages were built on, now thin wrappers over the
// Dusk primitives in components/ui so every page that still imports from here
// gets the new look. New code should import from '@/components/ui' directly.

/** The small credit line on an item imported from someone else's catalog; opens their page in a new tab. */
export function Credit({ item, className }: { item: Pick<Item, 'meta'>; className?: string }) {
  const credit = creditOf(item.meta)
  if (!credit) return null
  return (
    <p className={className ? `credit ${className}` : 'credit'}>
      <a href={credit.url} target="_blank" rel="noopener noreferrer" className="credit__link lift">
        {credit.label}
      </a>
    </p>
  )
}

export function SourceChip({ item }: { item: Pick<Item, 'source_platform' | 'source_url'> }) {
  const label = sourceLabel(item)
  if (!label) return null
  return <Tag>{label}</Tag>
}

/**
 * The page header in its old shape: `over` is what sat above the title (an
 * icon and the section name). Use `PageHeader` from '@/components/ui' in new
 * code: it takes `crumbs` and a two-tone title (`title` + `dim`).
 */
export function PageHeader({
  over,
  title,
  sub,
  actions,
}: {
  over?: ReactNode
  title: ReactNode
  sub?: ReactNode
  actions?: ReactNode
}) {
  return <UiPageHeader crumbs={over} title={title} sub={sub} actions={actions} />
}

export function EmptyState({
  icon,
  title,
  children,
  action,
}: {
  icon: ReactNode
  title: string
  children: ReactNode
  action?: { href: string; label: string }
}) {
  return (
    <UiEmptyState icon={icon} title={title} action={action}>
      {children}
    </UiEmptyState>
  )
}
