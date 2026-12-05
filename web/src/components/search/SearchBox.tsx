'use client'

import { useEffect, useRef, useState, useTransition } from 'react'
import { usePathname, useRouter } from 'next/navigation'
import { Search } from 'lucide-react'
import { Field, Keys } from '@/components/ui'

/** The global search field: updates ?q= as he types (debounced), Ctrl/Cmd+K focuses it. */
export function SearchBox({ initial }: { initial: string }) {
  const router = useRouter()
  const path = usePathname()
  const [value, setValue] = useState(initial)
  const [pending, start] = useTransition()
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const box = useRef<HTMLInputElement>(null)

  useEffect(() => {
    box.current?.focus()
    // Don't let a pending debounce fire after leaving the page
    return () => {
      if (timer.current) clearTimeout(timer.current)
    }
  }, [])

  // A suggestion link changed ?q= from outside the box: show it
  useEffect(() => {
    if (document.activeElement !== box.current) setValue(initial)
  }, [initial])

  const push = (q: string) => {
    if (timer.current) clearTimeout(timer.current)
    timer.current = setTimeout(() => {
      start(() => router.replace(q.trim() ? `${path}?q=${encodeURIComponent(q.trim())}` : path, { scroll: false }))
    }, 220)
  }

  return (
    <form
      className="search-form"
      role="search"
      data-pending={pending || undefined}
      onSubmit={(e) => {
        e.preventDefault()
        push(value)
      }}
    >
      <Field
        id="search-box"
        ref={box}
        className="search-field"
        size="lg"
        type="search"
        icon={<Search aria-hidden />}
        trailing={<Keys keys={['Ctrl', 'K']} className="search-field__keys" />}
        value={value}
        placeholder="Search everything you have and saved"
        aria-label="Search the vault"
        autoComplete="off"
        onChange={(e) => {
          setValue(e.target.value)
          push(e.target.value)
        }}
      />
    </form>
  )
}
