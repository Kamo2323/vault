// One screenshot of one page of the THROWAWAY local vault, signed in with the
// session that screens.ts saved. For building and reviewing the redesign.
//
//   VAULT_E2E=1 npx tsx tests/e2e/shoot.ts <path> <out.png> [options]
//
//   --width 1440        viewport width (390 for the iPhone layout)
//   --height 900        viewport height
//   --full              capture the whole page, not just the first screen
//   --scroll 800        scroll the page down this many px before the shot
//   --wait 800          extra ms to wait after the page settles (default 800)
//   --reduced           emulate the "reduce motion" system setting
//   --click "<css>"     click this element first (repeatable), then settle again
//   --hover "<css>"     hover this element before the shot
//   --frames 6 --every 250   take N shots every M ms right after load
//                       (out-0.png, out-1.png ...), for looking at an entrance
//
// Needs the dev server on VAULT_URL (default http://localhost:3000) and
// .data/e2e/screens-session.json (created by tests/e2e/screens.ts).

import { chromium } from 'playwright-core'
import { e2eStatePath, requireThrowawayVault } from './guard'

const BASE = process.env.VAULT_URL ?? 'http://localhost:3000'
requireThrowawayVault(BASE)

const argv = process.argv.slice(2)
const [rawRoute, out] = argv
// Git Bash rewrites an argument that starts with "/" into a Windows path
// ("/mine" becomes "C:/Program Files/Git/mine"); undo that, and allow "mine".
const route = rawRoute
  ? rawRoute.replace(/^[A-Za-z]:[\\/].*?[\\/]Git(?=[\\/]|$)/, '').replace(/\\/g, '/').replace(/^(?!\/)/, '/')
  : rawRoute
if (!route || !out) {
  console.error('usage: shoot.ts <path> <out.png> [--width n] [--height n] [--full] [--scroll n] [--wait ms] [--reduced] [--click css] [--hover css] [--frames n --every ms]')
  process.exit(1)
}
const num = (flag: string, fallback: number) => {
  const i = argv.indexOf(flag)
  return i > 0 ? Number(argv[i + 1]) : fallback
}
const all = (flag: string) => argv.flatMap((a, i) => (a === flag ? [argv[i + 1]] : []))
const has = (flag: string) => argv.includes(flag)

async function run() {
  const width = num('--width', 1440)
  const browser = await chromium.launch({ channel: 'chrome' })
  const ctx = await browser.newContext({
    viewport: { width, height: num('--height', width < 600 ? 844 : 900) },
    deviceScaleFactor: width < 600 ? 2 : 1,
    isMobile: width < 600,
    hasTouch: width < 600,
    storageState: e2eStatePath(),
    reducedMotion: has('--reduced') ? 'reduce' : 'no-preference',
  })
  const page = await ctx.newPage()
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`))
  page.on('console', (m) => m.type() === 'error' && errors.push(`console: ${m.text().slice(0, 200)}`))

  const frames = num('--frames', 0)
  if (frames > 0) {
    await page.goto(`${BASE}${route}`, { waitUntil: 'commit' })
    for (let i = 0; i < frames; i++) {
      await page.screenshot({ path: out.replace(/\.png$/, `-${i}.png`) })
      await page.waitForTimeout(num('--every', 250))
    }
  } else {
    await page.goto(`${BASE}${route}`)
    const settle = async () => {
      await page.waitForLoadState('networkidle').catch(() => null)
      await page.evaluate(() => document.fonts.ready)
      await page.evaluate(async () => {
        const imgs = [...document.images].filter((i) => !i.complete)
        await Promise.race([Promise.all(imgs.map((i) => new Promise((r) => (i.onload = i.onerror = r)))), new Promise((r) => setTimeout(r, 5000))])
      })
      await page.waitForTimeout(num('--wait', 800))
    }
    await settle()
    for (const css of all('--click')) {
      await page.locator(css).first().click()
      await settle()
    }
    const scroll = num('--scroll', 0)
    if (scroll) {
      await page.evaluate((y) => window.scrollTo(0, y), scroll)
      await page.waitForTimeout(500)
    }
    for (const css of all('--hover')) await page.locator(css).first().hover()
    await page.screenshot({ path: out, fullPage: has('--full') })
  }
  if (page.url().includes('/login')) console.log('WARNING: landed on /login (session missing or expired; run tests/e2e/screens.ts once)')
  for (const e of errors.slice(0, 8)) console.log(e)
  console.log(`shot ${route} -> ${out}`)
  await browser.close()
}

void run()
