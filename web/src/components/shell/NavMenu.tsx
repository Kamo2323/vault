'use client'

import Link from 'next/link'
import { useEffect, useId, useRef } from 'react'
import { usePathname } from 'next/navigation'
import { AnimatePresence, motion } from 'motion/react'
import { ArrowRight, ChevronDown, type LucideIcon } from 'lucide-react'
import type { Counts, Kind } from '@/lib/types'
import { KIND_LABEL, KIND_SLUG, MINE_KINDS, SAVED_KINDS } from '@/lib/types'
import { MS, T } from '@/components/motion/tokens'
import { POP_ITEM, usePopover } from '@/components/ui/usePopover'
import { KIND_ICON, NOTEBOOK_ICON } from './nav-icons'
import { OWNER } from '@/lib/shared/owner-client'
import type { VaultSection } from '@/lib/shared/owner'

export type NavWorld = 'mine' | 'saved'

type Entry = { href: string; name: string; icon: LucideIcon; count?: number }

const WORLD: Record<NavWorld, { name: string; href: string; all: string }> = {
  mine: { name: 'Mine', href: '/mine', all: 'Everything you have' },
  saved: { name: 'Saved', href: '/saved', all: 'All saved' },
}

/** The pages under a world, in the order the menu lists them. Kinds (and the notebook) not in `sections` are left out. */
export function navEntries(world: NavWorld, counts: Counts, sections: readonly VaultSection[] = OWNER.kinds): { kinds: Entry[]; extra: Entry[] } {
  const kinds: readonly Kind[] = (world === 'mine' ? MINE_KINDS : SAVED_KINDS).filter((kind) => sections.includes(kind))
  const count = (kind: Kind) => (world === 'mine' ? counts.mine[kind as 'skill' | 'repo' | 'mcp'] : counts.saved[kind])
  return {
    kinds: kinds.map((kind) => ({ href: `/${world}/${KIND_SLUG[kind]}`, name: KIND_LABEL[kind].many, icon: KIND_ICON[kind], count: count(kind) })),
    // The notebook is a page, not a kind: it sits under a rule, with no count
    extra: world === 'saved' && sections.includes('notebook') ? [{ href: '/saved/notebook', name: 'Notebook', icon: NOTEBOOK_ICON }] : [],
  }
}

/** Only one of the bar's menus is open at a time: each tells the others when it opens. */
const MENU_EVENT = 'vault:menu'

/**
 * A world in the top bar ("Mine", "Saved") and the glass menu under it: every
 * kind with its icon and count, and for Saved the Notebook under a rule.
 * Opens on click and on hover-intent. Keyboard: Enter, Space or the arrow keys
 * open it, the arrow keys, Home and End walk it, Escape closes it and puts
 * focus back on the trigger.
 */
export function NavMenu({ world, counts, defaultOpen = false }: { world: NavWorld; counts: Counts; defaultOpen?: boolean }) {
  const path = usePathname()
  const id = useId()
  const pop = usePopover(defaultOpen)
  const { open, setOpen } = pop
  // Opened by a click or the keyboard (stays until dismissed) rather than by hover (closes when the pointer leaves)
  const pinned = useRef(defaultOpen)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const lastPath = useRef(path)

  const { name, href, all } = WORLD[world]
  const { kinds, extra } = navEntries(world, counts)
  const total = kinds.reduce((n, e) => n + (e.count ?? 0), 0)
  const onNotebook = path === '/saved/notebook'
  const active = world === 'mine' ? path === '/mine' || path.startsWith('/mine/') : (path === '/saved' || path.startsWith('/saved/')) && !onNotebook

  const clearTimer = () => {
    if (timer.current) clearTimeout(timer.current)
    timer.current = null
  }

  useEffect(() => clearTimer, [])

  // However it closed (Escape, a click outside), the next hover starts fresh
  useEffect(() => {
    if (!open) pinned.current = false
  }, [open])

  // Going somewhere closes it
  useEffect(() => {
    if (lastPath.current === path) return
    lastPath.current = path
    pinned.current = false
    setOpen(false)
  }, [path, setOpen])

  useEffect(() => {
    if (open) window.dispatchEvent(new CustomEvent(MENU_EVENT, { detail: id }))
    const onOther = (e: Event) => {
      if ((e as CustomEvent<string>).detail !== id) {
        pinned.current = false
        setOpen(false)
      }
    }
    window.addEventListener(MENU_EVENT, onOther)
    return () => window.removeEventListener(MENU_EVENT, onOther)
  }, [open, id, setOpen])

  const row = (e: Entry) => {
    const here = path === e.href
    return (
      <li key={e.href}>
        <Link
          href={e.href}
          className="ui-pop__item"
          aria-current={here ? 'page' : undefined}
          onClick={() => {
            pinned.current = false
            setOpen(false)
          }}
          {...{ [POP_ITEM]: '' }}
        >
          <e.icon aria-hidden />
          <span>{e.name}</span>
          {e.count ? <span className="ui-pop__end">{e.count}</span> : null}
        </Link>
      </li>
    )
  }

  return (
    <div
      className="bar__menu"
      ref={pop.root}
      onPointerEnter={(e) => {
        if (e.pointerType !== 'mouse') return
        clearTimer()
        if (!open) timer.current = setTimeout(() => setOpen(true), MS.hoverOpen)
      }}
      onPointerLeave={(e) => {
        if (e.pointerType !== 'mouse') return
        clearTimer()
        if (open && !pinned.current) timer.current = setTimeout(() => setOpen(false), MS.hoverClose)
      }}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) {
          pinned.current = false
          setOpen(false)
        }
      }}
    >
      <button
        type="button"
        ref={pop.trigger}
        className="bar__link"
        data-active={active || undefined}
        data-active-narrow={(world === 'saved' && onNotebook) || undefined}
        aria-haspopup="true"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        onClick={(e) => {
          clearTimer()
          // Hover had already opened it: the click keeps it open rather than shutting it in his face
          if (open && !pinned.current && e.detail !== 0) {
            pinned.current = true
            return
          }
          if (!open && e.detail === 0) pop.focusOnOpen.current = 'first'
          pinned.current = !open
          setOpen(!open)
        }}
        onKeyDown={(e) => {
          if (!open && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) pinned.current = true
          pop.onTriggerKeyDown(e)
        }}
      >
        {name}
        <ChevronDown className="bar__chev" aria-hidden />
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            key="menu"
            id={id}
            ref={pop.panel}
            className="ui-pop bar__pop glass glass--dense"
            role="group"
            aria-label={name}
            tabIndex={-1}
            onKeyDown={pop.onPanelKeyDown}
            initial={{ opacity: 0, y: -6, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1, transition: T.base }}
            exit={{ opacity: 0, y: -4, transition: T.exit }}
          >
            <ul className="ui-pop__list">
              <li>
                <Link
                  href={href}
                  className="ui-pop__item bar__pop-all"
                  aria-current={path === href ? 'page' : undefined}
                  onClick={() => {
                    pinned.current = false
                    setOpen(false)
                  }}
                  {...{ [POP_ITEM]: '' }}
                >
                  <span>{all}</span>
                  <span className="ui-pop__end">
                    {total > 0 ? total : null}
                    <ArrowRight aria-hidden />
                  </span>
                </Link>
              </li>
              <li className="ui-pop__rule" role="separator" />
              {kinds.map(row)}
              {extra.length > 0 && <li className="ui-pop__rule" role="separator" />}
              {extra.map(row)}
            </ul>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
