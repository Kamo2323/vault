import { describe, expect, it, vi } from 'vitest'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { SAVED_KINDS, type Counts } from '@/lib/types'

vi.mock('next/navigation', () => ({ usePathname: () => '/saved/videos', useRouter: () => ({ refresh() {}, push() {} }) }))

const counts: Counts = {
  mine: { skill: 3, repo: 2, mcp: 1 },
  saved: { skill: 1, repo: 2, mcp: 3, website: 4, image: 5, reel: 6, post: 7, video: 8 },
}

describe('top bar nav', () => {
  it('lists Saved in order with the new pages and the notebook, and counts them', async () => {
    const { NavMenu } = await import('@/components/shell/NavMenu')
    const html = renderToStaticMarkup(createElement(NavMenu, { world: 'saved', counts, defaultOpen: true }))
    const saved = html.slice(html.indexOf('aria-label="Saved"'))
    const order = ['Skills', 'Repos', 'MCP servers', 'Websites', 'Images', 'Videos', 'Reels', 'X posts', 'Notebook'].map((name) => saved.indexOf(`<span>${name}</span>`))
    expect(order.every((i) => i > 0)).toBe(true)
    expect([...order].sort((a, b) => a - b)).toEqual(order)
    expect(saved).toContain('href="/saved/x-posts"')
    expect(saved).toContain('href="/saved/videos"')
    expect(saved).toContain('href="/saved/notebook"')
    // the current page is marked, and the counts show
    const current = saved.match(/<a [^>]*aria-current="page"[^>]*>/g) ?? []
    expect(current).toHaveLength(1)
    expect(current[0]).toContain('href="/saved/videos"')
    expect(saved).toContain('<span class="ui-pop__end">8</span>')
    expect(saved).toContain('<span class="ui-pop__end">7</span>')
  })
  it('marks the current section in the bar, and keeps Home, Mine, Saved, Notebook in that order', async () => {
    const { TopBar } = await import('@/components/shell/TopBar')
    const html = renderToStaticMarkup(createElement(TopBar, { counts, chatOpen: false, busy: false, onToggleChat() {} }))
    const nav = html.slice(html.indexOf('aria-label="Vault"'), html.indexOf('</nav>'))
    const order = ['>Home<', '>Mine<', '>Saved<', '>Notebook<'].map((name) => nav.indexOf(name))
    expect(order.every((i) => i > 0)).toBe(true)
    expect([...order].sort((a, b) => a - b)).toEqual(order)
    // on /saved/videos the Saved world is the current section, and only that one
    expect(nav.match(/data-active="true"/g) ?? []).toHaveLength(1)
    expect(nav).toMatch(/<button [^>]*data-active="true"[^>]*>Saved</)
  })
  it('SAVED_KINDS puts videos before reels and posts last', () => {
    expect(SAVED_KINDS.slice(-4)).toEqual(['image', 'video', 'reel', 'post'])
  })
})

describe('copy for the new pages', () => {
  it('has an empty-state line for every saved kind, without em dashes', async () => {
    const { SAVED_EMPTY, SAVED_SUB } = await import('@/app/_lib/kinds')
    for (const kind of SAVED_KINDS) {
      expect(SAVED_EMPTY[kind].length).toBeGreaterThan(10)
      expect(SAVED_SUB[kind] + SAVED_EMPTY[kind]).not.toMatch(/—/)
    }
  })
})

describe('video embeds', () => {
  it('only builds youtube-nocookie and vimeo player addresses from plain ids', async () => {
    const { embedSrc } = await import('@/components/items/VideoPlayer')
    expect(embedSrc({ provider: 'youtube', id: 'dQw4w9WgXcQ' })).toBe('https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?autoplay=1&rel=0')
    expect(embedSrc({ provider: 'vimeo', id: '76979871' })).toBe('https://player.vimeo.com/video/76979871?autoplay=1')
    expect(embedSrc({ provider: 'youtube', id: 'x"><script>' })).toBeNull()
    expect(embedSrc({ provider: 'vimeo', id: 'abc' })).toBeNull()
    expect(embedSrc(null)).toBeNull()
  })
})
