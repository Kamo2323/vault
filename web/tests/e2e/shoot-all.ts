// The whole site of the THROWAWAY local vault as full-page screenshots, at
// desktop (1440) and iPhone (390) width, signed in with the session that
// screens.ts saved. Also prints every console error and page error it sees.
//
//   VAULT_E2E=1 npx tsx tests/e2e/shoot-all.ts [outDir] [--only <name-part>]
//
// Default outDir: ../design/screens-dusk/after. Needs the dev server on
// VAULT_URL (default http://localhost:3000). Changes nothing in the vault.

import { mkdirSync } from 'node:fs'
import path from 'node:path'
import { chromium, type Page } from 'playwright-core'
import { e2eStatePath, requireThrowawayVault } from './guard'

const BASE = process.env.VAULT_URL ?? 'http://localhost:3000'
requireThrowawayVault(BASE)

const argv = process.argv.slice(2)
const onlyAt = argv.indexOf('--only')
const only = onlyAt >= 0 ? argv[onlyAt + 1] : null
const outArg = argv[0] && !argv[0].startsWith('--') ? argv[0] : null
const OUT = path.resolve(outArg ?? path.join(process.cwd(), '..', 'design', 'screens-dusk', 'after'))

type Shot = { name: string; url: string; click?: string; desktopOnly?: boolean }
type Listed = { id: string; title: string; kind: string; group_id?: string | null; meta?: { member_ids?: string[] } }

async function settle(page: Page) {
  await page.waitForLoadState('networkidle').catch(() => null)
  await page.evaluate(() => document.fonts.ready)
  // Walk down the page so lazy images load, then come back to the top
  await page.evaluate(async () => {
    const step = Math.max(400, window.innerHeight - 100)
    for (let y = 0; y < document.documentElement.scrollHeight; y += step) {
      window.scrollTo(0, y)
      await new Promise((r) => setTimeout(r, 90))
    }
    window.scrollTo(0, 0)
    const imgs = [...document.images].filter((i) => !i.complete)
    await Promise.race([Promise.all(imgs.map((i) => new Promise((r) => (i.onload = i.onerror = r)))), new Promise((r) => setTimeout(r, 5000))])
  })
  await page.waitForTimeout(2200)
}

async function run() {
  mkdirSync(OUT, { recursive: true })
  const browser = await chromium.launch({ channel: 'chrome' })
  const problems: string[] = []

  const desk = await browser.newContext({ viewport: { width: 1440, height: 900 }, storageState: e2eStatePath() })
  const api = desk.request
  const list = async (q: string) => ((await (await api.get(`${BASE}/api/items?${q}`)).json()) as { items: Listed[] }).items
  const first = async (q: string) => (await list(q))[0]

  const images = await list('world=saved&kind=image')
  const set = images.find((i) => (i.meta?.member_ids?.length ?? 0) > 0)
  const image = images.find((i) => !(i.meta?.member_ids?.length ?? 0))
  const kinds: [string, string][] = [
    ['skill', 'world=saved&kind=skill'],
    ['repo', 'world=saved&kind=repo'],
    ['mcp', 'world=saved&kind=mcp'],
    ['website', 'world=saved&kind=website'],
    ['video', 'world=saved&kind=video'],
    ['reel', 'world=saved&kind=reel'],
    ['post', 'world=saved&kind=post'],
    ['mine-skill', 'world=mine&kind=skill'],
    ['mine-repo', 'world=mine&kind=repo'],
    ['mine-mcp', 'world=mine&kind=mcp'],
  ]

  const shots: Shot[] = [
    { name: 'home', url: '/' },
    { name: 'saved', url: '/saved' },
    { name: 'saved-skills', url: '/saved/skills' },
    { name: 'saved-repos', url: '/saved/repos' },
    { name: 'saved-mcp', url: '/saved/mcp-servers' },
    { name: 'saved-websites', url: '/saved/websites' },
    { name: 'saved-images', url: '/saved/images' },
    { name: 'saved-videos', url: '/saved/videos' },
    { name: 'saved-reels', url: '/saved/reels' },
    { name: 'saved-xposts', url: '/saved/x-posts' },
    { name: 'notebook', url: '/saved/notebook' },
    { name: 'mine', url: '/mine' },
    { name: 'mine-skills', url: '/mine/skills' },
    { name: 'mine-repos', url: '/mine/repos' },
    { name: 'mine-mcp', url: '/mine/mcp-servers' },
    { name: 'search', url: '/search?q=landing' },
    { name: 'search-none', url: '/search?q=zzzzqqq' },
    { name: 'devices', url: '/devices' },
    { name: 'devices-iphone', url: '/devices/iphone' },
    { name: 'chat', url: '/chat' },
    { name: 'not-found', url: '/item/does-not-exist' },
    { name: 'chat-docked', url: '/saved/images', click: '.bar__add', desktopOnly: true },
    { name: 'menu-saved', url: '/', click: '.bar button:has-text("Saved")', desktopOnly: true },
  ]
  if (image) shots.push({ name: 'images-viewer', url: `/saved/images?view=${image.id}` }, { name: 'item-image', url: `/item/${image.id}` })
  if (set) shots.push({ name: 'images-viewer-set', url: `/saved/images?view=${set.id}` }, { name: 'item-set', url: `/item/${set.id}` })
  for (const [name, q] of kinds) {
    const it = await first(q)
    if (it) shots.push({ name: `item-${name}`, url: `/item/${it.id}` })
  }

  const phone = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    storageState: e2eStatePath(),
  })

  for (const [ctx, width] of [[desk, 1440], [phone, 390]] as const) {
    const page = await ctx.newPage()
    let current = ''
    page.on('pageerror', (e) => problems.push(`${current}: pageerror: ${e.message.slice(0, 240)}`))
    page.on('console', (m) => {
      if (m.type() === 'error') problems.push(`${current}: console: ${m.text().slice(0, 240)}`)
    })
    for (const s of shots) {
      if (only && !s.name.includes(only)) continue
      if (s.desktopOnly && width !== 1440) continue
      current = `${s.name}-${width}`
      try {
        await page.goto(`${BASE}${s.url}`)
        await settle(page)
        if (s.click) {
          await page.locator(s.click).first().click()
          await page.waitForTimeout(900)
        }
        if (page.url().includes('/login')) problems.push(`${current}: landed on /login`)
        await page.screenshot({ path: path.join(OUT, `${current}.png`), fullPage: !s.click })
        console.log('saved', current)
      } catch (e) {
        problems.push(`${current}: FAILED ${(e as Error).message.slice(0, 200)}`)
      }
    }
    await page.close()
  }

  console.log(`\n${problems.length} problem(s)`)
  for (const p of problems) console.log(' -', p)
  await browser.close()
}

void run()
