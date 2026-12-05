'use client'

import Link from 'next/link'
import { useEffect, useRef, useState, type Ref } from 'react'
import { usePathname } from 'next/navigation'
import { ArrowUpRight, KeyRound, Search, X } from 'lucide-react'
import type { Counts } from '@/lib/types'
import { Button, Dot, Keys } from '@/components/ui'
import { NavMenu, navEntries } from './NavMenu'
import { OWNER, sectionEnabled } from '@/lib/shared/owner-client'

/** Focuses the big search field when he is already on the Search page. */
export function focusSearchBox(): boolean {
  const box = document.getElementById('search-box') as HTMLInputElement | null
  if (!box) return false
  box.focus()
  box.select()
  return true
}

/**
 * The top bar: the wordmark, the nav (Home, Mine and Saved with their menus,
 * Notebook), the search field that leads to Search (Ctrl K does the same from
 * anywhere), Devices, and the "Add to vault" button that opens and closes the
 * chat. Fixed, 64px, glass over whatever is behind it. Hidden on a phone,
 * where the slim header and the tab bar take over.
 */
export function TopBar({
  counts,
  chatOpen,
  busy,
  onToggleChat,
  addRef,
}: {
  counts: Counts
  /** Whether the chat is showing, for the button's pressed state. */
  chatOpen: boolean
  /** A job is queued or running: the button carries the lit dot. */
  busy: boolean
  onToggleChat: () => void
  addRef?: Ref<HTMLButtonElement | HTMLAnchorElement>
}) {
  const path = usePathname()
  const showMine = navEntries('mine', counts).kinds.length > 0
  const showSaved = navEntries('saved', counts).kinds.length > 0
  const [mac, setMac] = useState(false)
  const [scrolled, setScrolled] = useState(false)
  const sentinel = useRef<HTMLSpanElement>(null)

  useEffect(() => setMac(/Mac|iPhone|iPad/.test(navigator.userAgent)), [])

  // Over the painting the bar is thin glass; once the page has scrolled under
  // it, it darkens so the nav stays readable over anything
  useEffect(() => {
    const el = sentinel.current
    if (!el || typeof IntersectionObserver === 'undefined') return
    const io = new IntersectionObserver(([entry]) => setScrolled(!entry.isIntersecting))
    io.observe(el)
    return () => io.disconnect()
  }, [])

  return (
    <>
      <span ref={sentinel} className="bar-sentinel" aria-hidden />
      <header className="bar" data-scrolled={scrolled || undefined}>
        <div className="bar__in">
          <Link href="/" className="bar__word">
            {OWNER.vaultName}
          </Link>

          <nav className="bar__nav" aria-label="Vault">
            <Link href="/" className="bar__link" data-active={path === '/' || undefined} aria-current={path === '/' ? 'page' : undefined}>
              Home
            </Link>
            {showMine && <NavMenu world="mine" counts={counts} />}
            {showSaved && <NavMenu world="saved" counts={counts} />}
            {sectionEnabled('notebook') && (
            <Link
              href="/saved/notebook"
              className="bar__link bar__link--notebook"
              data-active={path === '/saved/notebook' || undefined}
              aria-current={path === '/saved/notebook' ? 'page' : undefined}
            >
              Notebook
            </Link>
            )}
          </nav>

          <div className="bar__end">
            <Link
              href="/search"
              className="bar__search"
              data-active={path === '/search' || undefined}
              aria-label="Search the vault"
              aria-keyshortcuts={mac ? 'Meta+K' : 'Control+K'}
              title="Search the vault"
              onClick={(e) => {
                if (path === '/search' && focusSearchBox()) e.preventDefault()
              }}
            >
              <Search aria-hidden />
              <span className="bar__search-text">Search the vault</span>
              <Keys className="bar__search-keys" keys={mac ? ['⌘', 'K'] : ['Ctrl', 'K']} />
            </Link>
            {OWNER.signIn && (
              <Button variant="icon" href="/devices" icon={KeyRound} className="bar__devices" on={path.startsWith('/devices')} aria-label="Devices" title="Devices" />
            )}
            <Button
              ref={addRef}
              className="bar__add"
              icon={ArrowUpRight}
              swapIcon={X}
              swapped={chatOpen}
              nudge={chatOpen ? 'none' : 'diag'}
              onClick={onToggleChat}
              aria-expanded={chatOpen}
              aria-controls={chatOpen ? 'vault-chat' : undefined}
            >
              Add to vault
              {busy && <Dot className="bar__busy" tone="lit" pulse label="A job is running" />}
            </Button>
          </div>
        </div>
      </header>
    </>
  )
}
