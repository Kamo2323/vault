import Link from 'next/link'
import { Fragment, type ReactNode } from 'react'

export type Crumb = { label: string; href?: string }

/**
 * The breadcrumb on its own: "Saved / Images". The last crumb is the current page.
 *
 *   <Crumbs items={[{ label: 'Saved', href: '/saved' }, { label: 'Images' }]} />
 */
export function Crumbs({ items, className }: { items: Crumb[]; className?: string }) {
  return (
    <nav className={className ? `ui-crumbs ${className}` : 'ui-crumbs'} aria-label="Breadcrumb">
      {items.map((c, i) => (
        <Fragment key={`${c.label}-${i}`}>
          {i > 0 && (
            <span className="ui-crumbs__sep" aria-hidden>
              /
            </span>
          )}
          {c.href && i < items.length - 1 ? <Link href={c.href}>{c.label}</Link> : <span aria-current={i === items.length - 1 ? 'page' : undefined}>{c.label}</span>}
        </Fragment>
      ))}
    </nav>
  )
}

/**
 * The header every list page shares: breadcrumb, a two-tone title (the name in
 * white, then the count and noun at half strength), the page's one-line
 * description, and its actions on the right.
 *
 *   <PageHeader
 *     crumbs={[{ label: 'Saved', href: '/saved' }, { label: 'Images' }]}
 *     title="Images" dim="12 references"
 *     sub={SAVED_SUB.image}
 *     actions={<Button variant="ghost" icon={Copy}>Copy all for Claude</Button>}
 *   />
 */
export function PageHeader({
  crumbs,
  title,
  dim,
  sub,
  actions,
  className,
}: {
  /** The breadcrumb as a list, or any node to put in its place. */
  crumbs?: Crumb[] | ReactNode
  /** The first tone of the headline. */
  title: ReactNode
  /** The second tone: "12 references", "for later.", "on this computer." */
  dim?: ReactNode
  /** One line under the title. */
  sub?: ReactNode
  /** Buttons at the right, on the title's baseline. */
  actions?: ReactNode
  className?: string
}) {
  return (
    <header className={className ? `ui-phead ${className}` : 'ui-phead'}>
      {Array.isArray(crumbs) ? <Crumbs items={crumbs as Crumb[]} /> : crumbs ? <div className="ui-crumbs">{crumbs}</div> : null}
      <div className="ui-phead__row">
        <div className="ui-phead__text">
          <h1 className="ui-phead__title">
            {title}
            {dim ? (
              <>
                {' '}
                <span className="dim">{dim}</span>
              </>
            ) : null}
          </h1>
          {sub && <p className="ui-phead__sub">{sub}</p>}
        </div>
        {/* phead__actions is kept beside the new name for tests/e2e/smoke.ts */}
        {actions && <div className="ui-phead__actions phead__actions">{actions}</div>}
      </div>
    </header>
  )
}
