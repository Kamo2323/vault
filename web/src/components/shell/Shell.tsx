'use client'

import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { AnimatePresence, motion, type Variants } from 'motion/react'
import { KeyRound } from 'lucide-react'
import type { Counts } from '@/lib/types'
import { CHAT_EVENT } from '@/components/chat/bus'
import { ChatPanel } from '@/components/chat/ChatPanel'
import { ChatProvider, useVaultChat } from '@/components/chat/ChatProvider'
import { PageFade } from '@/components/motion/PageFade'
import { T } from '@/components/motion/tokens'
import { Button } from '@/components/ui'
import { TopBar } from './TopBar'
import { MobileTabBar } from './MobileTabBar'
import { CommandK } from './CommandK'
import { OWNER } from '@/lib/shared/owner-client'

const COOKIE = 'vault_chat'
/** At this width and up the chat docks beside the page; below it, it slides over. */
const DOCKS = '(min-width: 1280px)'
/** Below this the phone layout applies: no top bar, a tab bar, and /chat instead of a panel. */
const PHONE = '(max-width: 767px)'

type Mode = 'dock' | 'drawer'

const panel: Variants = {
  from: (mode: Mode) => (mode === 'drawer' ? { x: '100%', opacity: 0 } : { x: 28, opacity: 0 }),
  in: { x: 0, opacity: 1, transition: T.slow },
  out: (mode: Mode) => (mode === 'drawer' ? { x: '100%', opacity: 0, transition: T.exitSlow } : { x: 28, opacity: 0, transition: T.exitSlow }),
}

/**
 * The signed-in frame: the top bar, the page, and the "Add to vault" chat.
 * The chat is closed until the bar's button opens it (remembered in a cookie,
 * so the server renders it the way he left it). At 1280px and up it docks on
 * the right and the page narrows; below that it slides over as a modal
 * drawer. A phone gets a slim header, a tab bar and the /chat page instead.
 */
export function Shell({ counts, chatOpen, children }: { counts: Counts; chatOpen: boolean; children: ReactNode }) {
  return (
    <ChatProvider>
      <Frame counts={counts} chatOpen={chatOpen}>
        {children}
      </Frame>
    </ChatProvider>
  )
}

function Frame({ counts, chatOpen, children }: { counts: Counts; chatOpen: boolean; children: ReactNode }) {
  const path = usePathname()
  const router = useRouter()
  const busy = useVaultChat()?.busy ?? false
  const [open, setOpen] = useState(chatOpen)
  const [drawer, setDrawer] = useState(false)
  // Whether there is room to dock. Unknown until the browser says; the server assumes there is.
  const [docks, setDocks] = useState(true)
  const appRef = useRef<HTMLDivElement>(null)
  const dockRef = useRef<HTMLElement>(null)
  const addRef = useRef<HTMLButtonElement | HTMLAnchorElement>(null)
  /** Set when the bar's button opens the docked chat: the cursor goes straight into the composer. */
  const focusComposer = useRef(false)
  const onChatPage = path === '/chat'

  const remember = useCallback((value: boolean) => {
    setOpen(value)
    document.cookie = `${COOKIE}=${value ? 'open' : 'closed'}; path=/; max-age=31536000; samesite=lax`
    try {
      localStorage.setItem(COOKIE, value ? 'open' : 'closed')
    } catch {
      // private mode: the cookie still carries it
    }
  }, [])

  const show = useCallback(() => {
    if (window.matchMedia(PHONE).matches) router.push('/chat')
    else if (window.matchMedia(DOCKS).matches) remember(true)
    else setDrawer(true)
  }, [router, remember])

  const toggle = () => {
    if (onChatPage) {
      // The chat is the page here: the button just puts the cursor in it
      document.querySelector<HTMLTextAreaElement>('.chat--page textarea')?.focus()
    } else if (window.matchMedia(DOCKS).matches) {
      focusComposer.current = !open
      remember(!open)
    } else setDrawer((d) => !d)
  }

  // He opened the docked chat to paste something: put the cursor in it (not on touch, where it would raise the keyboard)
  useEffect(() => {
    if (!open || !focusComposer.current) return
    focusComposer.current = false
    if (window.matchMedia('(pointer: fine)').matches) dockRef.current?.querySelector('textarea')?.focus({ preventScroll: true })
  }, [open])

  // Close the slide-over on navigation
  useEffect(() => setDrawer(false), [path])

  useEffect(() => {
    const wide = window.matchMedia(DOCKS)
    const sync = () => setDocks(wide.matches)
    sync()
    wide.addEventListener('change', sync)
    return () => wide.removeEventListener('change', sync)
  }, [])

  // Something on the page asked for the chat (sendToChat / openChat): show it.
  // The message itself is sent by the ChatProvider.
  useEffect(() => {
    const onRequest = () => {
      if (!onChatPage) show()
    }
    window.addEventListener(CHAT_EVENT, onRequest)
    return () => window.removeEventListener(CHAT_EVENT, onRequest)
  }, [onChatPage, show])

  // The slide-over is a modal dialog while it is open: focus moves into it,
  // Escape closes it, the page behind goes inert, and focus goes back to the
  // button that opened it. If the window grows wide enough to dock the chat,
  // it stops being a drawer.
  useEffect(() => {
    if (!drawer) return
    const app = appRef.current
    const dock = dockRef.current
    const opener = addRef.current
    const behind = app ? Array.from(app.children).filter((el) => el !== dock && !el.classList.contains('chat-scrim')) : []
    behind.forEach((el) => el.setAttribute('inert', ''))
    dock?.focus()
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !e.defaultPrevented) setDrawer(false)
    }
    const wide = window.matchMedia(DOCKS)
    const onWide = () => wide.matches && setDrawer(false)
    window.addEventListener('keydown', onKey)
    wide.addEventListener('change', onWide)
    return () => {
      window.removeEventListener('keydown', onKey)
      wide.removeEventListener('change', onWide)
      behind.forEach((el) => el.removeAttribute('inert'))
      opener?.focus()
    }
  }, [drawer])

  const state = onChatPage ? 'none' : open ? 'open' : 'closed'
  const showing = !onChatPage && (open || drawer)
  // The way it leaves has to match the way it came in, even though `drawer` is already false by then
  const mode = useRef<Mode>('dock')
  if (showing) mode.current = drawer ? 'drawer' : 'dock'

  return (
    <div className="app" data-chat={state} ref={appRef}>
      <a href="#main" className="skip">
        Skip to the page
      </a>
      <CommandK />
      <TopBar counts={counts} chatOpen={!onChatPage && (drawer || (open && docks))} busy={busy} onToggleChat={toggle} addRef={addRef} />

      <header className="mhead">
        <Link href="/" className="bar__word">
          {OWNER.vaultName}
        </Link>
        {OWNER.signIn && <Button variant="icon" href="/devices" icon={KeyRound} className="mhead__devices" aria-label="Devices" />}
      </header>

      <main className="main" id="main" tabIndex={-1}>
        <PageFade>{children}</PageFade>
      </main>

      <AnimatePresence initial={false} custom={mode.current}>
        {showing && (
          <motion.aside
            key="chat"
            id="vault-chat"
            className="dock glass glass--dense"
            ref={dockRef}
            data-drawer={drawer || undefined}
            aria-label="Add to vault"
            role={drawer ? 'dialog' : undefined}
            aria-modal={drawer || undefined}
            tabIndex={-1}
            custom={mode.current}
            variants={panel}
            initial="from"
            animate="in"
            exit="out"
          >
            <ChatPanel variant="dock" onCollapse={() => {
                if (drawer) setDrawer(false)
                else {
                  remember(false)
                  addRef.current?.focus({ preventScroll: true })
                }
              }} />
          </motion.aside>
        )}
      </AnimatePresence>
      <AnimatePresence>
        {drawer && !onChatPage && (
          <motion.div
            key="scrim"
            className="chat-scrim"
            onClick={() => setDrawer(false)}
            aria-hidden
            initial={{ opacity: 0 }}
            animate={{ opacity: 1, transition: T.slow }}
            exit={{ opacity: 0, transition: T.exitSlow }}
          />
        )}
      </AnimatePresence>

      <MobileTabBar busy={busy} />
    </div>
  )
}
