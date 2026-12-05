'use client'

import { useCallback, useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react'

/** Everything inside a popover that the arrow keys walk through carries this attribute. */
export const POP_ITEM = 'data-pop-item'

function items(panel: HTMLElement | null): HTMLElement[] {
  return panel ? Array.from(panel.querySelectorAll<HTMLElement>(`[${POP_ITEM}]`)) : []
}

/**
 * Open state and keyboard for a small popover hanging off a trigger (Select,
 * the nav menus): a click outside or Escape closes it, Escape and choosing put
 * focus back on the trigger, and the arrow keys, Home and End walk the items.
 * Spread nothing; wire `root`, `trigger` and `panel` refs and call the handlers.
 */
export function usePopover(initialOpen = false) {
  const [open, setOpen] = useState(initialOpen)
  const root = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  /** Set before opening from the keyboard: which item takes focus once the panel is in the page. */
  const focusOnOpen = useRef<'first' | 'last' | 'current' | null>(null)

  const close = useCallback((refocus = false) => {
    setOpen(false)
    if (refocus) trigger.current?.focus()
  }, [])

  useEffect(() => {
    if (!open) return
    const want = focusOnOpen.current
    focusOnOpen.current = null
    if (want) {
      const list = items(panel.current)
      const current = list.find((el) => el.getAttribute('aria-selected') === 'true' || el.hasAttribute('aria-current'))
      const target = want === 'last' ? list[list.length - 1] : want === 'current' ? (current ?? list[0]) : list[0]
      target?.focus()
    }
    const onDown = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.preventDefault()
      const inside = root.current?.contains(document.activeElement)
      setOpen(false)
      if (inside) trigger.current?.focus()
    }
    document.addEventListener('pointerdown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  /** On the trigger: the arrow keys open the panel and move into it. */
  const onTriggerKeyDown = useCallback(
    (e: ReactKeyboardEvent) => {
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
      e.preventDefault()
      if (open) {
        const list = items(panel.current)
        ;(e.key === 'ArrowDown' ? list[0] : list[list.length - 1])?.focus()
        return
      }
      focusOnOpen.current = e.key === 'ArrowDown' ? 'current' : 'last'
      setOpen(true)
    },
    [open],
  )

  /** On the panel: walk the items; a letter jumps to the next item starting with it. */
  const onPanelKeyDown = useCallback((e: ReactKeyboardEvent) => {
    const list = items(panel.current)
    if (!list.length) return
    const at = list.indexOf(document.activeElement as HTMLElement)
    let next: HTMLElement | undefined
    if (e.key === 'ArrowDown') next = list[(at + 1) % list.length]
    else if (e.key === 'ArrowUp') next = list[(at - 1 + list.length) % list.length]
    else if (e.key === 'Home') next = list[0]
    else if (e.key === 'End') next = list[list.length - 1]
    else if (e.key === 'Tab') {
      setOpen(false)
      return
    } else if (e.key.length === 1 && /\S/.test(e.key) && !e.ctrlKey && !e.metaKey && !e.altKey) {
      const letter = e.key.toLowerCase()
      const order = [...list.slice(at + 1), ...list.slice(0, at + 1)]
      next = order.find((el) => (el.textContent ?? '').trim().toLowerCase().startsWith(letter))
      if (!next) return
    } else return
    e.preventDefault()
    next?.focus()
  }, [])

  return { open, setOpen, close, root, trigger, panel, focusOnOpen, onTriggerKeyDown, onPanelKeyDown }
}
