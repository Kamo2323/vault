'use client'

import Link from 'next/link'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { ArrowUp, Check, Clock, PanelRightClose, Trash2, WifiOff, X } from 'lucide-react'
import type { Item, Job, JobStep, Message } from '@/lib/types'
import { firstUrl } from '@/lib/shared/match-keys'
import { itemToClaudeMarkdown } from '@/lib/shared/claude-md'
import { isLive, useChat, type ChatSnapshot } from '@/lib/client/chat'
import { Cover } from '@/components/items/Cover'
import { CopyButton } from '@/components/items/CopyButton'
import { SourceChip } from '@/components/items/bits'
import { Markdown } from '@/components/items/Markdown'
import { installPromptForCopy, safeHttpUrl } from '@/components/items/safe'
import { Button, Dot, Tag } from '@/components/ui'
import { useVaultChat } from './ChatProvider'

const TRY = ['https://github.com/excalidraw/excalidraw', 'What was that diagram skill I saved?']

type ChatState = ReturnType<typeof useChat>
type PanelProps = { variant?: 'dock' | 'page'; onCollapse?: () => void }

/**
 * The "Add to vault" chat: the docked or slid-over panel (`variant="dock"`)
 * and the full page at /chat (`variant="page"`). Inside the signed-in frame it
 * reads the shared chat state; anywhere else it keeps its own.
 *
 * To send a message into it from another component, use `sendToChat()` from
 * '@/components/chat/bus'.
 */
export function ChatPanel(props: PanelProps) {
  const shared = useVaultChat()
  return shared ? <ChatView {...props} chat={shared} /> : <OwnChat {...props} />
}

function OwnChat(props: PanelProps) {
  const chat = useChat()
  return <ChatView {...props} chat={chat} />
}

function ChatView({ variant = 'dock', onCollapse, chat }: PanelProps & { chat: ChatState }) {
  const { snap, error, sending, send, clear } = chat
  const [draft, setDraft] = useState('')
  const thread = useRef<HTMLDivElement>(null)
  const stick = useRef(true)
  const area = useRef<HTMLTextAreaElement>(null)

  const messages = snap?.messages ?? []
  const offline = snap ? !snap.helper.online : false
  const waiting = snap?.jobs.some((j) => j.status === 'queued') ?? false

  // Stay pinned to the newest turn unless he has scrolled up to read
  useLayoutEffect(() => {
    const el = thread.current
    if (el && stick.current) el.scrollTop = el.scrollHeight
  }, [snap])

  useEffect(() => {
    // Desktop only: on a phone, focusing would throw the keyboard up over the thread
    if (variant === 'page' && window.matchMedia('(pointer: fine)').matches) area.current?.focus()
  }, [variant])

  const submit = async (text?: string) => {
    const value = (text ?? draft).trim()
    if (!value || sending) return
    stick.current = true
    const ok = await send(value.slice(0, 2000))
    if (ok && text === undefined) setDraft('')
  }

  return (
    <section className={`chat${variant === 'page' ? ' chat--page' : ''}`} aria-label="Add to vault">
      <header className="chat__head">
        <h2>Add to vault</h2>
        <div className="chat__head-actions">
          {messages.length > 0 && <Button variant="icon" icon={Trash2} onClick={clear} title="Clear the chat" aria-label="Clear the chat" />}
          {onCollapse && (
            <Button variant="icon" icon={variant === 'dock' ? PanelRightClose : X} onClick={onCollapse} title="Hide the chat" aria-label="Hide the chat" />
          )}
        </div>
      </header>

      {offline ? (
        <div className="offline" role="status">
          <WifiOff aria-hidden />
          <span>Your computer is offline. Links wait here and get filed when it&apos;s back.</span>
        </div>
      ) : (
        <span />
      )}

      <div
        className="thread"
        ref={thread}
        onScroll={(e) => {
          const el = e.currentTarget
          stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 60
        }}
        aria-live="polite"
      >
        {snap && messages.length === 0 && <Intro onTry={(t) => submit(t)} />}
        {messages.map((m) => (m.role === 'user' ? <UserTurn key={m.id} message={m} snap={snap!} /> : <AgentTurn key={m.id} message={m} snap={snap!} />))}
      </div>

      <form
        className="composer"
        onSubmit={(e) => {
          e.preventDefault()
          submit()
        }}
      >
        <div className="composer__box">
          <textarea
            ref={area}
            rows={1}
            value={draft}
            placeholder="Paste a link, or ask about the vault"
            aria-label="Paste a link, or ask about the vault"
            maxLength={2000}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault()
                submit()
              }
            }}
          />
          <button type="submit" className="send" data-live={draft.trim() ? '' : undefined} disabled={sending} aria-label="Send">
            <ArrowUp aria-hidden />
          </button>
        </div>
        {error && <p className="composer__error">{error}</p>}
        {!error && waiting && offline && <span className="sr-only">Waiting for your computer</span>}
      </form>
    </section>
  )
}

function Intro({ onTry }: { onTry: (text: string) => void }) {
  return (
    <div className="intro">
      <p>
        Send a link and it gets looked at, checked against what you already have, and filed with an image and a short write-up. Anything you
        write beside the link becomes your note. Say &ldquo;for web design&rdquo; and it gets that label. Start with <b>note:</b> to jot a line in your
        notebook instead.
      </p>
      <div className="intro__kinds">
        {['GitHub repos', 'Skills', 'MCP servers', 'Websites', 'Images', 'Videos', 'X posts', 'Reels and TikToks'].map((k) => (
          <Tag key={k}>{k}</Tag>
        ))}
      </div>
      <div className="intro__try">
        <span className="turn__from">Try</span>
        {TRY.map((t) => (
          <button key={t} type="button" onClick={() => onTry(t)}>
            {t}
          </button>
        ))}
      </div>
    </div>
  )
}

function UserTurn({ message, snap }: { message: Message; snap: ChatSnapshot }) {
  const job = snap.jobs.find((j) => j.id === message.job_id)
  const url = firstUrl(message.body)
  const href = url ? safeHttpUrl(url.startsWith('http') ? url : `https://${url}`) : null
  const rest = url ? message.body.replace(url, '').trim() : ''
  return (
    <div className="turn turn--user">
      {job?.source === 'shortcut' && <span className="turn__from">Shared from your iPhone</span>}
      <div className="bubble">
        {url ? (
          <>
            {href ? (
              <a href={href} target="_blank" rel="noreferrer">
                {url.replace(/^https?:\/\/(www\.)?/, '')}
              </a>
            ) : (
              url
            )}
            {rest && `\n${rest}`}
          </>
        ) : (
          message.body
        )}
      </div>
    </div>
  )
}

function StepMark({ state }: { state: JobStep['state'] | 'wait' }) {
  if (state === 'active') return <Dot tone="lit" pulse label="Working" />
  if (state === 'wait')
    return (
      <span className="tick tick--wait">
        <Clock aria-hidden />
      </span>
    )
  return <span className={`tick${state === 'failed' ? ' tick--fail' : ''}`}>{state === 'failed' ? <X aria-hidden /> : <Check aria-hidden />}</span>
}

function Steps({ job, offline }: { job: Job; offline: boolean }) {
  const steps = job.steps
  if (steps.length === 0 && isLive(job)) {
    const waitingOnPc = job.status === 'queued' && offline
    return (
      <div className="steps">
        <div className="step" data-state="active">
          <span className="step__mark">
            <StepMark state={waitingOnPc ? 'wait' : 'active'} />
          </span>
          <span>{waitingOnPc ? 'Waiting for your computer' : job.kind === 'question' ? 'Looking through the vault…' : 'Thinking about it…'}</span>
        </div>
      </div>
    )
  }
  return (
    <div className="steps">
      {steps.map((s, i) => (
        <div key={`${i}-${s.label}`} className="step" data-state={s.state}>
          <span className="step__mark">
            <StepMark state={s.state} />
          </span>
          <span>{s.label}</span>
        </div>
      ))}
    </div>
  )
}

function AgentTurn({ message, snap }: { message: Message; snap: ChatSnapshot }) {
  const job = snap.jobs.find((j) => j.id === message.job_id)
  const offline = !snap.helper.online
  const items = (job?.result_item_ids ?? []).map((id) => snap.items.find((i) => i.id === id)).filter((x): x is Item => Boolean(x))
  const text = message.body || (job?.kind === 'question' ? job.answer_md ?? '' : '')
  return (
    <div className="turn">
      {job && (job.kind === 'add' || isLive(job) || job.steps.length > 0) && <Steps job={job} offline={offline} />}
      {items.length > 0 && <Filed items={items} />}
      {text && (
        <Markdown className="agent-text" images={false}>
          {text}
        </Markdown>
      )}
      {job?.status === 'failed' && job.error && !text && <p className="agent-error">{job.error}</p>}
    </div>
  )
}

function Filed({ items }: { items: Item[] }) {
  const [lead, ...rest] = items
  const install = lead.world === 'saved' ? lead.meta.install_prompt : undefined
  const site = typeof window !== 'undefined' ? window.location.origin : ''
  return (
    <div className="filed-list">
      <article className="filed">
        <Cover className="filed__cover" src={lead.cover_url} alt={lead.cover_alt} title={lead.title} kind={lead.kind} seed={lead.id} />
        <div className="filed__body">
          <h3 className="filed__title">
            <Link href={`/item/${lead.id}`} className="filed__link">
              {lead.title}
            </Link>
          </h3>
          <p className="filed__desc">{lead.tagline}</p>
          <div className="filed__foot">
            <SourceChip item={lead} />
            <div className="filed__actions">
              {install ? (
                <CopyButton text={installPromptForCopy(install, lead)} label="Copy install prompt" />
              ) : (
                <CopyButton text={itemToClaudeMarkdown(lead, site)} label="Copy for Claude" icon="claude" />
              )}
            </div>
          </div>
        </div>
      </article>
      {rest.map((item) => (
        <Link key={item.id} href={`/item/${item.id}`} className="filed-mini">
          <Cover src={item.cover_url} title={item.title} kind={item.kind} seed={item.id} variant="tile" />
          <span className="filed-mini__text">
            <span className="filed-mini__title">{item.title}</span>
            <span className="filed-mini__desc">{item.tagline}</span>
          </span>
        </Link>
      ))}
    </div>
  )
}
