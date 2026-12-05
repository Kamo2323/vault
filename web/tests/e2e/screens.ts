// Screenshots of every main page at desktop (1440x900) and iPhone (390x844)
// widths, signed in for real: Chrome's virtual authenticator enrolls a
// passkey with a setup code from the helper API. Before the shots, the chat
// gets a real finished question and add, driven through the helper routes the
// PC helper uses (claim -> steps -> complete).
//
// THROWAWAY VAULTS ONLY. This script clears the chat, adds a saved item and
// uses the helper routes. It refuses to run unless VAULT_URL is
// http://localhost:* and VAULT_E2E=1, and it only removes what it created in
// the run (it refuses to start if the chat already has messages or jobs).
//
//   PGLITE_DIR=../.data/e2e npm run seed     (dev server stopped)
//   PGLITE_DIR=../.data/e2e npm run dev      (separate terminal)
//   VAULT_E2E=1 npx tsx tests/e2e/screens.ts
//   (VAULT_HELPER_TOKEN comes from web/.env.local; see tests/e2e/guard.ts)

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { chromium, type APIRequestContext, type Browser, type BrowserContext, type Page } from 'playwright-core'
import { e2eStatePath, requireThrowawayVault } from './guard'

const BASE = process.env.VAULT_URL ?? 'http://localhost:3000'
requireThrowawayVault(BASE)
const OUT = process.env.SCREENS_OUT ? path.resolve(process.env.SCREENS_OUT) : path.resolve(process.cwd(), '..', 'design', 'screens')
const ONLY = process.argv.slice(2)
// The desktop session survives between runs: setup codes only work on a vault with no devices yet
const STATE = e2eStatePath()

function helperToken(): string {
  if (process.env.VAULT_HELPER_TOKEN) return process.env.VAULT_HELPER_TOKEN
  const env = readFileSync(path.resolve(process.cwd(), '.env.local'), 'utf8')
  const m = env.match(/^VAULT_HELPER_TOKEN=(.+)$/m)
  if (!m) throw new Error('VAULT_HELPER_TOKEN missing from .env.local')
  return m[1].trim()
}

const TOKEN = helperToken()

async function helper<T>(route: string, body?: unknown): Promise<T> {
  const res = await fetch(`${BASE}/api/helper/${route}`, {
    method: 'POST',
    headers: { authorization: `Bearer ${TOKEN}`, 'content-type': 'application/json' },
    body: JSON.stringify(body ?? {}),
  })
  if (!res.ok) throw new Error(`helper ${route}: ${res.status} ${await res.text()}`)
  return (await res.json()) as T
}

async function addAuthenticator(page: Page) {
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('WebAuthn.enable')
  await cdp.send('WebAuthn.addVirtualAuthenticator', {
    options: { protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true },
  })
}

async function settle(page: Page) {
  await page.waitForLoadState('networkidle').catch(() => null)
  await page.evaluate(() => document.fonts.ready)
  // Let the rise-in animations finish and lazy images decode
  await page.evaluate(async () => {
    const imgs = [...document.images].filter((i) => !i.complete)
    await Promise.race([Promise.all(imgs.map((i) => new Promise((r) => (i.onload = i.onerror = r)))), new Promise((r) => setTimeout(r, 4000))])
  })
  await page.waitForTimeout(700)
}

async function shot(page: Page, name: string, url: string, width: number, full = false) {
  if (ONLY.length && !ONLY.includes(name)) return
  await page.goto(`${BASE}${url}`)
  // The dev server's floating indicator is not part of the app
  await page.addStyleTag({ content: 'nextjs-portal { display: none !important; }' })
  await settle(page)
  const file = path.join(OUT, `${name}-${width}${full ? '-full' : ''}.png`)
  await page.screenshot({ path: file, fullPage: full })
  console.log('saved', path.relative(process.cwd(), file))
}

/** Fills the chat with a finished question and a finished add, through the helper API. */
async function seedChat(page: Page) {
  const api = page.request
  // Never touch chat history or jobs that were here before this run
  const before = (await (await api.get(`${BASE}/api/chat`)).json()) as { messages: unknown[]; jobs: unknown[] }
  if (before.messages.length > 0 || before.jobs.length > 0) {
    throw new Error('The chat already has messages or jobs. Run against a fresh throwaway vault (PGLITE_DIR=../.data/e2e); nothing was changed.')
  }
  const prior = (await (await api.get(`${BASE}/api/items?world=saved&q=tldraw`)).json()) as { items: unknown[] }
  if (prior.items.length > 0) {
    throw new Error('A saved item matching "tldraw" already exists, so this run could not tell its own apart. Use a fresh throwaway vault; nothing was changed.')
  }
  made.api = api
  made.chatWasEmpty = true
  await helper('heartbeat', { version: 'screens', host: 'screens' })

  const excal = (await (await api.get(`${BASE}/api/items?world=saved&kind=skill&q=excalidraw`)).json()) as { items: { id: string; title: string }[] }
  await api.post(`${BASE}/api/chat`, { data: { text: 'What was that diagram skill I saved?' } })
  const q = await helper<{ job: { id: string } }>('jobs/claim')
  await helper(`jobs/${q.job.id}/complete`, {
    status: 'done',
    answer_md: excal.items[0]
      ? `That's [${excal.items[0].title}](/item/${excal.items[0].id}), in Saved › Skills. You found it in a TikTok from @buildwithai; it turns a prompt into a hand-drawn diagram.`
      : 'Nothing like that in the vault yet.',
  })

  await api.post(`${BASE}/api/chat`, { data: { text: 'https://github.com/tldraw/tldraw love the infinite canvas' } })
  const add = await helper<{ job: { id: string } }>('jobs/claim')
  const steps = [
    'Read github.com/tldraw/tldraw',
    'It’s a repo: an infinite canvas SDK for React',
    'Not in your repos',
    'Filed in Saved › Repos',
  ]
  await helper(`jobs/${add.job.id}/steps`, { steps: steps.map((label) => ({ label, state: 'done' })) })
  made.addJobId = add.job.id
  await helper(`jobs/${add.job.id}/complete`, {
    status: 'done',
    items: [
      {
        kind: 'repo',
        title: 'tldraw',
        tagline: 'An infinite canvas SDK for React',
        description: 'tldraw is a library for building infinite canvas apps: whiteboards, diagram tools and design surfaces, in React.',
        body_md:
          '## What it is\n\nAn SDK for infinite canvas experiences in React.\n\n## What it does\n\n- A full whiteboard out of the box\n- Custom shapes and tools\n- Multiplayer through a sync layer\n- Exports to SVG and PNG\n\n## Built with\n\nTypeScript, React\n\n## How to run it\n\n```\nnpm install tldraw\n```',
        cover_url: 'https://opengraph.githubassets.com/1/tldraw/tldraw',
        source_url: 'https://github.com/tldraw/tldraw',
        source_platform: 'github',
        note: 'love the infinite canvas',
        tags: ['canvas', 'react'],
        meta: { install_prompt: 'Add tldraw to my current React project with `npm install tldraw` and render a <Tldraw /> canvas on a test page.', stack: ['TypeScript', 'React'] },
        match_keys: ['url:github.com/tldraw/tldraw', 'github:tldraw/tldraw'],
      },
    ],
  })
}

/** What this run created, so cleanup removes exactly that and nothing else. */
const made: { api: APIRequestContext | null; chatWasEmpty: boolean; addJobId: string | null } = { api: null, chatWasEmpty: false, addJobId: null }

async function cleanup() {
  const api = made.api
  if (!api) return
  // Items the add job filed (tracked through the job, not by name)
  if (made.addJobId) {
    const snap = (await (await api.get(`${BASE}/api/chat`)).json()) as { jobs: { id: string; result_item_ids?: string[] }[] }
    for (const id of snap.jobs.find((j) => j.id === made.addJobId)?.result_item_ids ?? []) await api.delete(`${BASE}/api/items/${id}`)
  }
  // The chat was empty when we started, so every message in it is ours
  if (made.chatWasEmpty) await api.delete(`${BASE}/api/chat`)
}

async function run() {
  mkdirSync(OUT, { recursive: true })
  const browser = await chromium.launch({ channel: 'chrome' })
  try {
    await body(browser)
  } finally {
    await cleanup().catch((e) => console.error('cleanup failed:', e))
    await browser.close()
  }
}

async function body(browser: Browser) {
  // Signed out: the login page
  const anon = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  await shot(await anon.newPage(), 'login', '/login', 1440)
  const anonPhone = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true })
  await shot(await anonPhone.newPage(), 'login', '/login', 390)
  await anon.close()
  await anonPhone.close()

  // Desktop: reuse the saved session, or enroll the vault's first passkey with a setup code
  const desk: BrowserContext = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    storageState: existsSync(STATE) ? STATE : undefined,
  })
  const page = await desk.newPage()
  await addAuthenticator(page)
  const state = (await (await page.request.get(`${BASE}/api/auth/state`)).json()) as { enrolled: boolean; signedIn: boolean }
  if (!state.signedIn) {
    if (state.enrolled) throw new Error(`The vault already has a device and ${STATE} is missing or expired. Clear the auth tables (server stopped) and rerun.`)
    const { code } = await helper<{ code: string }>('setup-code')
    await page.goto(`${BASE}/enroll`)
    await page.fill('input[name="setup-code"]', code)
    await page.fill('input[name="device-name"]', 'Windows PC (Chrome)')
    await page.click('button[type="submit"]')
    await page.waitForURL(`${BASE}/`, { timeout: 20000 })
    console.log('enrolled with a setup code and signed in')
  } else console.log('signed in with the saved session')
  mkdirSync(path.dirname(STATE), { recursive: true })
  writeFileSync(STATE, JSON.stringify(await desk.storageState()))

  await seedChat(page)

  const items = async (q: string) => ((await (await page.request.get(`${BASE}/api/items?${q}`)).json()) as { items: { id: string; title: string }[] }).items
  const repo = (await items('world=mine&kind=repo')).find((i) => i.title === 'Kestrel') ?? (await items('world=mine&kind=repo'))[0]
  const site = (await items('world=saved&kind=website')).find((i) => i.title === 'Linear') ?? (await items('world=saved&kind=website'))[0]

  const pages: [string, string][] = [
    ['home', '/'],
    ['saved-skills', '/saved/skills'],
    ['saved-websites', '/saved/websites'],
    ['saved-repos', '/saved/repos'],
    ['saved-reels', '/saved/reels'],
    ['mine-skills', '/mine/skills'],
    ['mine-repos', '/mine/repos'],
    ['mine-mcp', '/mine/mcp-servers'],
    ['item-repo', `/item/${repo.id}`],
    ['item-website', `/item/${site.id}`],
    ['search', '/search?q=video'],
    ['devices', '/devices'],
  ]
  for (const [name, url] of pages) await shot(page, name, url, 1440)
  await shot(page, 'home', '/', 1440, true)
  await shot(page, 'mine-skills', '/mine/skills', 1440, true)
  // Medium width: no docked chat, the Add to vault button instead
  await page.setViewportSize({ width: 1100, height: 800 })
  await shot(page, 'home', '/', 1100)
  await page.setViewportSize({ width: 1440, height: 900 })

  // The iPhone width, with the same session
  const phone = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1',
  })
  // The iPhone joins the real way: Request access -> approve from the PC -> its own passkey
  const mobile = await phone.newPage()
  await addAuthenticator(mobile)
  await mobile.goto(`${BASE}/login`)
  await mobile.addStyleTag({ content: 'nextjs-portal { display: none !important; }' })
  await mobile.getByRole('button', { name: 'Request access' }).click()
  await mobile.locator('input[name="device-name"]').fill('iPhone')
  await mobile.getByRole('button', { name: 'Request access' }).click()
  await mobile.locator('.code-big').waitFor()
  await settle(mobile)
  if (!ONLY.length || ONLY.includes('login-code')) {
    await mobile.screenshot({ path: path.join(OUT, 'login-code-390.png') })
    console.log('saved login-code-390.png')
  }
  // The PC sees the request on Devices and approves it
  if (!ONLY.length || ONLY.includes('devices-request')) {
    await page.goto(`${BASE}/devices`)
    await page.addStyleTag({ content: 'nextjs-portal { display: none !important; }' })
    await page.locator('.drow--request').waitFor()
    await settle(page)
    await page.screenshot({ path: path.join(OUT, 'devices-request-1440.png') })
    console.log('saved devices-request-1440.png')
  }
  const devices = (await (await page.request.get(`${BASE}/api/devices`)).json()) as { requests: { id: string; deviceName: string }[] }
  const req = devices.requests.find((r) => r.deviceName === 'iPhone')
  if (!req) throw new Error('the iPhone request did not reach Devices')
  await page.request.post(`${BASE}/api/devices/requests/${req.id}/approve`, { data: {} })
  await mobile.getByRole('button', { name: 'Create passkey' }).click({ timeout: 10000 })
  await mobile.waitForURL(`${BASE}/`, { timeout: 20000 })
  console.log('iPhone approved and signed in with its own passkey')
  for (const [name, url] of pages) await shot(mobile, name, url, 390)
  await shot(mobile, 'chat', '/chat', 390)
  await shot(mobile, 'home', '/', 390, true)
}

run().catch((e) => {
  console.error(e)
  process.exit(1)
})
