'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { Bookmark, HardDrive, House, Plus, Search } from 'lucide-react'
import { Dot } from '@/components/ui'
import { MINE_KINDS, SAVED_KINDS } from '@/lib/types'
import { sectionEnabled } from '@/lib/shared/owner-client'

/**
 * The phone's bottom bar: Home, Saved, Mine, Search, Add. Glass, with the
 * home-indicator inset respected. The lit colour appears only on the Add tab,
 * and only while a job is running.
 */
export function MobileTabBar({ busy = false }: { busy?: boolean }) {
  const path = usePathname()
  const on = (prefix: string) => (prefix === '/' ? path === '/' : path === prefix || path.startsWith(`${prefix}/`))
  const tab = (href: string) => ({ href, className: 'tab', 'data-active': on(href) || undefined, 'aria-current': on(href) ? ('page' as const) : undefined })
  return (
    <nav className="tabbar" aria-label="Tabs">
      <Link {...tab('/')}>
        <House aria-hidden />
        Home
      </Link>
      {SAVED_KINDS.some(sectionEnabled) && (
        <Link {...tab('/saved')}>
          <Bookmark aria-hidden />
          Saved
        </Link>
      )}
      {MINE_KINDS.some(sectionEnabled) && (
        <Link {...tab('/mine')}>
          <HardDrive aria-hidden />
          Mine
        </Link>
      )}
      <Link {...tab('/search')}>
        <Search aria-hidden />
        Search
      </Link>
      <Link {...tab('/chat')}>
        <span className="tab__add">
          <Plus aria-hidden />
          {busy && <Dot className="tab__busy" tone="lit" pulse label="A job is running" />}
        </span>
        Add
      </Link>
    </nav>
  )
}
