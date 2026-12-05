// vault.config.json's "kinds": unticked kinds (and the notebook) leave the
// menus, the tab bar and Home; the owner name reaches the greeting.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import type { Counts } from '@/lib/types'

vi.mock('next/navigation', () => ({ usePathname: () => '/', useRouter: () => ({ refresh() {}, push() {} }) }))

const counts: Counts = {
  mine: { skill: 3, repo: 2, mcp: 1 },
  saved: { skill: 1, repo: 2, mcp: 3, website: 4, image: 5, reel: 6, post: 7, video: 8 },
}

/** Loads a module fresh under a given config (owner-client reads it once, at import). */
async function withConfig<T>(config: object, path: string): Promise<T> {
  vi.stubEnv('NEXT_PUBLIC_VAULT_CONFIG', JSON.stringify(config))
  vi.resetModules()
  return (await import(/* @vite-ignore */ path)) as T
}

afterEach(() => {
  vi.unstubAllEnvs()
  vi.resetModules()
})

describe('navEntries', () => {
  it('lists only the enabled kinds, and the notebook only when enabled', async () => {
    const { navEntries } = await import('@/components/shell/NavMenu')
    const saved = navEntries('saved', counts, ['skill', 'website', 'image'])
    expect(saved.kinds.map((e) => e.name)).toEqual(['Skills', 'Websites', 'Images'])
    expect(saved.extra).toEqual([])
    expect(navEntries('saved', counts, ['website', 'notebook']).extra.map((e) => e.href)).toEqual(['/saved/notebook'])
    expect(navEntries('mine', counts, ['repo', 'video']).kinds.map((e) => e.href)).toEqual(['/mine/repos'])
  })
})

describe('top bar and tab bar under a config', () => {
  it('hides unticked kinds, the Notebook and (sign-in off) Devices', async () => {
    const config = { ownerName: 'Ana', kinds: ['skill', 'repo', 'website', 'image'], signIn: false }
    const { TopBar } = await withConfig<typeof import('@/components/shell/TopBar')>(config, '@/components/shell/TopBar')
    const bar = renderToStaticMarkup(createElement(TopBar, { counts, chatOpen: false, busy: false, onToggleChat() {} }))
    expect(bar).toContain("Ana&#x27;s Vault")
    expect(bar).toContain('>Mine<')
    expect(bar).toContain('>Saved<')
    expect(bar).not.toContain('>Notebook<')
    expect(bar).not.toContain('href="/devices"')

    const { NavMenu } = await import('@/components/shell/NavMenu')
    const menu = renderToStaticMarkup(createElement(NavMenu, { world: 'saved', counts, defaultOpen: true }))
    expect(menu).toContain('href="/saved/websites"')
    for (const hidden of ['/saved/videos', '/saved/reels', '/saved/x-posts', '/saved/mcp-servers', '/saved/notebook']) expect(menu).not.toContain(`href="${hidden}"`)
    // the "All saved" total counts only what is listed: skills 1 + repos 2 + websites 4 + images 5
    expect(menu).toContain('<span class="ui-pop__end">12<')
  })

  it('drops the Mine menu and tab when no Mine kind is ticked, and shows Devices with sign-in on', async () => {
    const config = { kinds: ['website', 'notebook'], signIn: true }
    const { TopBar } = await withConfig<typeof import('@/components/shell/TopBar')>(config, '@/components/shell/TopBar')
    const bar = renderToStaticMarkup(createElement(TopBar, { counts, chatOpen: false, busy: false, onToggleChat() {} }))
    expect(bar).toContain('My Vault')
    expect(bar).not.toContain('>Mine<')
    expect(bar).toContain('>Notebook<')
    expect(bar).toContain('href="/devices"')
    const { MobileTabBar } = await import('@/components/shell/MobileTabBar')
    const tabs = renderToStaticMarkup(createElement(MobileTabBar))
    expect(tabs).not.toContain('href="/mine"')
    expect(tabs).toContain('href="/saved"')
  })
})

describe('greeting', () => {
  it('names the owner, or just greets when no name is set', async () => {
    const { greetingLine } = await import('@/components/home/Hero')
    expect(greetingLine('Good evening', 'Ana')).toBe('Good evening, Ana.')
    expect(greetingLine('Good evening', '')).toBe('Good evening.')
  })
})

describe('Home data', () => {
  it('leaves unticked kinds and the notebook out of the tiles, counts and strips', async () => {
    const config = { kinds: ['skill', 'website'], importMine: false }
    vi.stubEnv('NEXT_PUBLIC_VAULT_CONFIG', JSON.stringify(config))
    vi.resetModules()
    const db = await import('@/lib/server/db')
    await db.useTestDb()
    try {
    const { insertItem } = await import('@/lib/server/items')
    const item = (kind: 'website' | 'video' | 'skill', title: string) =>
      insertItem('saved', { kind, title, tagline: 't', description: 'd', match_keys: [`url:${title}`] })
    await item('website', 'site-one')
    await item('video', 'video-one')
    await item('skill', 'skill-one')
    const { loadHome } = await import('@/components/home/data')
    const home = await loadHome()
    expect(home.kinds.map((k) => k.kind).sort()).toEqual(['skill', 'website'])
    expect(home.emptyKinds).toEqual([])
    expect(home.savedTotal).toBe(2)
    expect(home.recent.map((r) => r.title)).not.toContain('video-one')
    expect(home.mine.map((m) => m.kind)).toEqual(['skill'])
    expect(home.notebookOn).toBe(false)
    expect(home.importMine).toBe(false)
    } finally {
      db.resetTestDb()
    }
  })
})
