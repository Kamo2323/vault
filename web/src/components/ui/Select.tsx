'use client'

import Link from 'next/link'
import { useId } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { Check, ChevronDown } from 'lucide-react'
import { T } from '@/components/motion/tokens'
import { POP_ITEM, usePopover } from './usePopover'

export type SelectOption = {
  value: string
  label: string
  /** Make the option a link: the choice lives in the URL. */
  href?: string
}

/**
 * A "Sort / Newest first" trigger that opens a short list of choices on glass.
 * Give the options `href` for a choice that lives in the URL, or pass
 * `onChange`. Arrow keys, Home, End, a first letter, Enter and Escape all work.
 *
 *   <Select label="Sort" value={sort} options={[
 *     { value: 'new', label: 'Newest first', href: '?sort=new' },
 *     { value: 'old', label: 'Oldest first', href: '?sort=old' },
 *   ]} />
 */
export function Select({
  label,
  value,
  options,
  onChange,
  align = 'start',
  scroll = false,
  className,
}: {
  /** The quiet word before the value ("Sort", "Sets"). Also names the list. */
  label: string
  value: string
  options: SelectOption[]
  onChange?: (value: string) => void
  /** Which edge of the trigger the list lines up with. */
  align?: 'start' | 'end'
  /** With href options: scroll to the top on change. Default false. */
  scroll?: boolean
  className?: string
}) {
  const id = useId()
  const pop = usePopover()
  const current = options.find((o) => o.value === value) ?? options[0]

  return (
    <div
      className={className ? `ui-select ${className}` : 'ui-select'}
      ref={pop.root}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) pop.setOpen(false)
      }}
    >
      <button
        type="button"
        ref={pop.trigger}
        className="ui-select__trigger"
        aria-haspopup="listbox"
        aria-expanded={pop.open}
        aria-controls={pop.open ? id : undefined}
        onClick={(e) => {
          // Opened from the keyboard: step straight into the list
          if (!pop.open && e.detail === 0) pop.focusOnOpen.current = 'current'
          pop.setOpen((o) => !o)
        }}
        onKeyDown={pop.onTriggerKeyDown}
      >
        <span className="ui-select__label">{label}</span>
        <span>{current?.label}</span>
        <ChevronDown aria-hidden />
      </button>
      <AnimatePresence>
        {pop.open && (
          <motion.div
            key="list"
            id={id}
            ref={pop.panel}
            className="ui-pop glass glass--dense"
            data-align={align}
            role="listbox"
            aria-label={label}
            tabIndex={-1}
            onKeyDown={pop.onPanelKeyDown}
            initial={{ opacity: 0, y: -4, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1, transition: T.base }}
            exit={{ opacity: 0, y: -2, transition: T.exit }}
          >
            <div className="ui-pop__list">
              {options.map((o) => {
                const on = o.value === current?.value
                const shared = { className: 'ui-pop__item', role: 'option', 'aria-selected': on, [POP_ITEM]: '' }
                const body = (
                  <>
                    <span>{o.label}</span>
                    {on && (
                      <span className="ui-select__check">
                        <Check aria-hidden />
                      </span>
                    )}
                  </>
                )
                const choose = () => {
                  onChange?.(o.value)
                  pop.close(true)
                }
                return o.href ? (
                  <Link key={o.value} href={o.href} scroll={scroll} onClick={choose} {...shared}>
                    {body}
                  </Link>
                ) : (
                  <button key={o.value} type="button" onClick={choose} {...shared}>
                    {body}
                  </button>
                )
              })}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
