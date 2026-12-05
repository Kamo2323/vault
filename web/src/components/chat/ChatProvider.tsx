'use client'

import { createContext, useContext, useEffect, useMemo, type ReactNode } from 'react'
import { isLive, useChat } from '@/lib/client/chat'
import { CHAT_EVENT } from './bus'

type Chat = ReturnType<typeof useChat>

export type VaultChat = Chat & {
  /** True while a job is queued or running: the top bar's dot and the phone's Add tab light up. */
  busy: boolean
}

const ChatContext = createContext<VaultChat | null>(null)

/**
 * Holds the chat's live state once for the whole signed-in frame, so the
 * panel, the top bar and the phone's tab bar read the same snapshot from one
 * poller. It also sends the messages that arrive through `sendToChat()`.
 */
export function ChatProvider({ children }: { children: ReactNode }) {
  const chat = useChat()
  const { snap, error, sending, send, clear } = chat
  const busy = snap?.jobs.some(isLive) ?? false

  useEffect(() => {
    const onRequest = (e: WindowEventMap[typeof CHAT_EVENT]) => {
      const text = e.detail?.text?.trim()
      if (text) void send(text.slice(0, 2000))
    }
    window.addEventListener(CHAT_EVENT, onRequest)
    return () => window.removeEventListener(CHAT_EVENT, onRequest)
  }, [send])

  const value = useMemo(() => ({ snap, error, sending, send, clear, busy }), [snap, error, sending, send, clear, busy])
  return <ChatContext.Provider value={value}>{children}</ChatContext.Provider>
}

/** The shared chat state, or null outside the signed-in frame. */
export function useVaultChat(): VaultChat | null {
  return useContext(ChatContext)
}
