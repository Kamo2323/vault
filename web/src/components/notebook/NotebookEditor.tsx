'use client'

import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { EditorContent, useEditor, useEditorState } from '@tiptap/react'
import { Bold, Check, Copy, Heading1, Heading2, Italic, Link2, List, ListChecks, ListOrdered, RefreshCw } from 'lucide-react'
import type { Notebook } from '@/lib/types'
import { api, ApiError, copyText } from '@/lib/client/api'
import { Button, Dot, Glass, type DotTone } from '@/components/ui'
import { notebookExtensions } from './extensions'
import { cleanMarkdown } from './markdown'

type Status = 'saved' | 'dirty' | 'saving' | 'error' | 'conflict'
const AUTOSAVE_MS = 800

interface Outline {
  level: number
  text: string
}

const STATUS_TEXT: Record<Status, string> = {
  saved: 'Saved',
  dirty: 'Typing…',
  saving: 'Saving…',
  error: 'Could not save. Trying again.',
  conflict: 'Not saved',
}

/** The dot beside the save state: green when it is safe, lit while it is on its way, red when it is not. */
const STATUS_TONE: Record<Status, DotTone> = {
  saved: 'ok',
  dirty: 'lit',
  saving: 'lit',
  error: 'danger',
  conflict: 'danger',
}

/** Tools that open a new group in the toolbar: a hairline is drawn before each. */
const GROUP_START = new Set(['bold', 'bullet', 'link'])

/**
 * The notebook: one long page you type straight into. Saves 800 ms after you stop typing, always
 * naming the version it started from, so a second device can never be overwritten: a stale save
 * is refused (409) and the page says so instead of replacing the newer text.
 */
export function NotebookEditor({ initial }: { initial: Notebook }) {
  const version = useRef(initial.version)
  const savedMd = useRef(initial.body_md)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const inflight = useRef(false)
  const stopped = useRef(false)
  const [status, setStatus] = useState<Status>('saved')
  const [outline, setOutline] = useState<Outline[]>([])
  const [copied, setCopied] = useState(false)

  const editor = useEditor({
    extensions: notebookExtensions(),
    content: initial.body_md,
    contentType: 'markdown',
    immediatelyRender: false,
    editorProps: { attributes: { class: 'nb__doc', 'aria-label': 'Notebook', spellcheck: 'true' } },
  })

  const readOutline = useCallback(() => {
    if (!editor) return
    const found: Outline[] = []
    editor.state.doc.descendants((node) => {
      if (node.type.name === 'heading' && node.textContent.trim()) found.push({ level: Number(node.attrs.level), text: node.textContent.trim() })
    })
    setOutline(found)
  }, [editor])

  const save = useCallback(async () => {
    if (!editor || inflight.current || stopped.current) return
    const md = cleanMarkdown(editor.getMarkdown())
    if (md === savedMd.current) {
      setStatus('saved')
      return
    }
    inflight.current = true
    setStatus('saving')
    try {
      const res = await api<{ notebook: Notebook }>('/api/notebook', { method: 'PUT', json: { body_md: md, version: version.current }, keepalive: md.length < 50_000 })
      version.current = res.notebook.version
      savedMd.current = md
      inflight.current = false
      // More typing happened while saving: go again
      if (cleanMarkdown(editor.getMarkdown()) !== md) {
        setStatus('dirty')
        timer.current = setTimeout(save, AUTOSAVE_MS)
      } else setStatus('saved')
    } catch (e) {
      inflight.current = false
      if (e instanceof ApiError && e.status === 409) {
        // Another device saved first. Stop saving; nothing newer is overwritten.
        stopped.current = true
        setStatus('conflict')
      } else if (e instanceof ApiError && e.sessionEnded) {
        setStatus('error')
      } else {
        setStatus('error')
        timer.current = setTimeout(save, 4000)
      }
    }
  }, [editor])

  useEffect(() => {
    if (!editor) return
    readOutline()
    const onUpdate = () => {
      readOutline()
      if (stopped.current) return
      setStatus((s) => (s === 'saving' ? s : 'dirty'))
      if (timer.current) clearTimeout(timer.current)
      timer.current = setTimeout(save, AUTOSAVE_MS)
    }
    editor.on('update', onUpdate)
    return () => {
      editor.off('update', onUpdate)
      if (timer.current) clearTimeout(timer.current)
    }
  }, [editor, save, readOutline])

  // Leaving the tab saves at once; coming back picks up a newer version if nothing here is unsaved
  useEffect(() => {
    if (!editor) return
    const onVisibility = async () => {
      if (document.hidden) {
        if (timer.current) clearTimeout(timer.current)
        void save()
        return
      }
      if (stopped.current || inflight.current || cleanMarkdown(editor.getMarkdown()) !== savedMd.current) return
      try {
        const res = await api<{ notebook: Notebook }>('/api/notebook')
        if (res.notebook.version > version.current && cleanMarkdown(editor.getMarkdown()) === savedMd.current) {
          version.current = res.notebook.version
          savedMd.current = res.notebook.body_md
          editor.commands.setContent(res.notebook.body_md, { contentType: 'markdown', emitUpdate: false })
          readOutline()
        }
      } catch {
        // offline: the next save reports it
      }
    }
    document.addEventListener('visibilitychange', onVisibility)
    return () => document.removeEventListener('visibilitychange', onVisibility)
  }, [editor, save, readOutline])

  const reload = async () => {
    if (!editor) return
    const res = await api<{ notebook: Notebook }>('/api/notebook')
    version.current = res.notebook.version
    savedMd.current = res.notebook.body_md
    stopped.current = false
    editor.commands.setContent(res.notebook.body_md, { contentType: 'markdown', emitUpdate: false })
    readOutline()
    setStatus('saved')
  }

  const active = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      h1: e?.isActive('heading', { level: 1 }) ?? false,
      h2: e?.isActive('heading', { level: 2 }) ?? false,
      bold: e?.isActive('bold') ?? false,
      italic: e?.isActive('italic') ?? false,
      bullet: e?.isActive('bulletList') ?? false,
      ordered: e?.isActive('orderedList') ?? false,
      task: e?.isActive('taskList') ?? false,
      link: e?.isActive('link') ?? false,
    }),
  })

  const tools = useMemo(
    () =>
      editor
        ? [
            { key: 'h1', label: 'Big heading', Icon: Heading1, on: active?.h1, run: () => editor.chain().focus().toggleHeading({ level: 1 }).run() },
            { key: 'h2', label: 'Heading', Icon: Heading2, on: active?.h2, run: () => editor.chain().focus().toggleHeading({ level: 2 }).run() },
            { key: 'bold', label: 'Bold', Icon: Bold, on: active?.bold, run: () => editor.chain().focus().toggleBold().run() },
            { key: 'italic', label: 'Italic', Icon: Italic, on: active?.italic, run: () => editor.chain().focus().toggleItalic().run() },
            { key: 'bullet', label: 'Bullet list', Icon: List, on: active?.bullet, run: () => editor.chain().focus().toggleBulletList().run() },
            { key: 'ordered', label: 'Numbered list', Icon: ListOrdered, on: active?.ordered, run: () => editor.chain().focus().toggleOrderedList().run() },
            { key: 'task', label: 'Checklist', Icon: ListChecks, on: active?.task, run: () => editor.chain().focus().toggleTaskList().run() },
            {
              key: 'link',
              label: 'Link',
              Icon: Link2,
              on: active?.link,
              run: () => {
                if (editor.isActive('link')) return void editor.chain().focus().unsetLink().run()
                const url = window.prompt('Link address')?.trim()
                if (!url) return
                const href = /^[a-z][a-z0-9+.-]*:/i.test(url) ? url : `https://${url}`
                if (/^https?:\/\//i.test(href)) editor.chain().focus().extendMarkRange('link').setLink({ href }).run()
              },
            },
          ]
        : [],
    [editor, active],
  )

  const jump = (index: number) => {
    const heads = document.querySelectorAll<HTMLElement>('.nb__doc h1, .nb__doc h2, .nb__doc h3')
    heads[index]?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  return (
    <div className="nb">
      <Glass dense flat className="nb__bar">
        <div className="nb__tools" role="toolbar" aria-label="Format">
          {tools.map(({ key, label, Icon, on, run }) => (
            <Fragment key={key}>
              {GROUP_START.has(key) && <span className="nb__sep" aria-hidden />}
              <Button variant="icon" className="nb__tool" icon={Icon} on={on} aria-label={label} title={label} aria-pressed={on} onMouseDown={(e) => e.preventDefault()} onClick={run} />
            </Fragment>
          ))}
        </div>
        <span className="nb__status" data-state={status} role="status" aria-live="polite">
          <Dot tone={STATUS_TONE[status]} />
          {STATUS_TEXT[status]}
        </span>
      </Glass>

      {status === 'conflict' && (
        <div className="nb__conflict" role="alert">
          <p>
            <b>Changed on another device.</b> Reload to see it. What you typed since is not saved, and nothing newer was overwritten.
          </p>
          <div className="nb__conflict-actions">
            <Button
              variant="ghost"
              icon={Copy}
              swapIcon={Check}
              swapped={copied}
              onClick={async () => {
                if (editor && (await copyText(editor.getMarkdown()))) {
                  setCopied(true)
                  setTimeout(() => setCopied(false), 2000)
                }
              }}
            >
              {copied ? 'Copied' : 'Copy what I typed'}
            </Button>
            <Button icon={RefreshCw} onClick={reload}>
              Reload
            </Button>
          </div>
        </div>
      )}

      <div className="nb__sheet">
        <EditorContent editor={editor} />
      </div>

      {outline.length > 1 && (
        <nav className="nb__outline" aria-label="Headings">
          <div className="nb__outline-in">
            <h2 className="nb__outline-title">On this page</h2>
            <ol>
              {outline.map((h, i) => (
                <li key={`${i}-${h.text}`} data-level={h.level}>
                  <button type="button" onClick={() => jump(i)}>
                    {h.text}
                  </button>
                </li>
              ))}
            </ol>
          </div>
        </nav>
      )}
    </div>
  )
}
