'use client'

import { useRef, useState } from 'react'
import { Link2 } from 'lucide-react'
import { Button, Field } from '@/components/ui'
import { sendToChat } from '@/components/chat/bus'

const HINT = 'Paste a link, or ask about the vault'

/** What the button will do with what is typed: the control names its action. */
function actionFor(text: string): string {
  const value = text.trim()
  if (!value || /^(https?:\/\/|www\.)\S+/i.test(value) || /^\S+\.[a-z]{2,}(\/\S*)?$/i.test(value)) return 'Save link'
  if (/^note\s*:/i.test(value)) return 'Add note'
  return 'Ask the vault'
}

/**
 * The hero's one action. What is sent goes into the "Add to vault" chat as if
 * he had typed it there, and the chat opens on it (the /chat page on a phone).
 */
export function HeroComposer() {
  const [value, setValue] = useState('')
  const input = useRef<HTMLInputElement>(null)
  return (
    <form
      className="home-composer"
      onSubmit={(e) => {
        e.preventDefault()
        if (!value.trim()) {
          input.current?.focus()
          return
        }
        sendToChat(value)
        setValue('')
      }}
    >
      <Field
        ref={input}
        size="lg"
        icon={<Link2 aria-hidden />}
        value={value}
        onChange={(e) => setValue(e.target.value)}
        placeholder={HINT}
        aria-label={HINT}
        maxLength={2000}
        autoComplete="off"
        autoCapitalize="off"
        spellCheck={false}
        enterKeyHint="send"
      />
      <Button size="lg" type="submit">
        {actionFor(value)}
      </Button>
    </form>
  )
}
