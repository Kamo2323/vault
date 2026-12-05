// The way into the "Add to vault" chat from anywhere on a signed-in page.
// The Home hero composer uses it: submitting a link there opens the chat with
// the message already sent.
//
//   import { sendToChat, openChat } from '@/components/chat/bus'
//
//   sendToChat('https://github.com/excalidraw/excalidraw for web design')
//   openChat()
//
// Both are plain functions (no hook, no context), safe to call from any Client
// Component's event handler. They do nothing on the server or on a page
// without the shell (sign-in).
//
// How it works: a `vault:chat` event on `window`. The Shell hears it and shows
// the chat (docked at 1280px and up, slid over below that, the /chat page on a
// phone). The chat's own state, which lives in the Shell so there is one
// poller for the panel, the top bar's dot and the phone's Add tab, sends the
// text.

export const CHAT_EVENT = 'vault:chat'

export type ChatRequest = {
  /** The message to send. Leave out to just open the chat. */
  text?: string
}

declare global {
  interface WindowEventMap {
    [CHAT_EVENT]: CustomEvent<ChatRequest>
  }
}

function request(detail: ChatRequest) {
  if (typeof window === 'undefined') return
  window.dispatchEvent(new CustomEvent<ChatRequest>(CHAT_EVENT, { detail }))
}

/**
 * Sends `text` into the chat as if he had typed it there, and opens the chat.
 * A link gets filed; `note: ...` goes to the Notebook; anything else is asked
 * of the vault. Empty text only opens the chat. Clear your own field after
 * calling: this does not report back (the chat shows any error itself).
 */
export function sendToChat(text: string) {
  const value = text.trim()
  request(value ? { text: value.slice(0, 2000) } : {})
}

/** Opens the chat without sending anything. */
export function openChat() {
  request({})
}
