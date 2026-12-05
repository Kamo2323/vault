// Shots of every place the Dusk painting appears, held still (reduced motion),
// for comparing the painting before and after a change to it. Read-only, local
// test site only, with the session saved by screens.ts.
//
//   npx tsx tests/e2e/painting-shots.ts <folder>
//   npx tsx tests/e2e/painting-shots.ts <folder> --compare <other folder>

import { chromium, type Browser } from 'playwright-core'
import { existsSync, mkdirSync } from 'node:fs'
import path from 'node:path'
import sharp from 'sharp'
import { e2eStatePath } from './guard'

const BASE = process.env.VAULT_URL ?? 'http://localhost:3000'
if (!/^http:\/\/localhost:\d+$/.test(BASE)) throw new Error('Local test site only')
const OUT = path.resolve(process.argv[2] ?? '.data/painting-shots')
const OTHER = process.argv[3] === '--compare' ? path.resolve(process.argv[4]) : null
mkdirSync(OUT, { recursive: true })

type Shot = { name: string; url: string; width: number; height: number; scale: number; phone?: boolean; signedOut?: boolean; clip?: number; bottom?: boolean }
const SHOTS: Shot[] = [
  { name: 'home-1440', url: '/', width: 1440, height: 900, scale: 1, clip: 760 },
  { name: 'home-1920-2x', url: '/', width: 1920, height: 1000, scale: 2, clip: 760 },
  { name: 'home-phone', url: '/', width: 390, height: 844, scale: 3, phone: true },
  { name: 'home-foot-1440', url: '/', width: 1440, height: 900, scale: 1, bottom: true },
  { name: 'band-1440', url: '/saved', width: 1440, height: 900, scale: 1, clip: 420 },
  { name: 'auth-1440', url: '/login', width: 1440, height: 900, scale: 1, signedOut: true },
]

async function take(browser: Browser, s: Shot) {
  const context = await browser.newContext({
    storageState: s.signedOut ? undefined : e2eStatePath(),
    viewport: { width: s.width, height: s.height },
    deviceScaleFactor: s.scale,
    isMobile: s.phone,
    hasTouch: s.phone,
    reducedMotion: 'reduce',
  })
  // VAULT_NO_CANVAS_BLUR=1: paint as a browser whose canvas cannot blur does (older Safari), to check that path too
  if (process.env.VAULT_NO_CANVAS_BLUR === '1') await context.addInitScript('delete CanvasRenderingContext2D.prototype.filter')
  const page = await context.newPage()
  const problems: string[] = []
  // A resource that fails to load (a thumbnail, the signed-out state check) is not the painting's business
  page.on('console', (m) => m.type() === 'error' && !m.text().startsWith('Failed to load resource') && problems.push(m.text().slice(0, 200)))
  page.on('pageerror', (e) => problems.push(e.message.slice(0, 200)))
  await page.goto(`${BASE}${s.url}`)
  await page.waitForSelector('.dusk-art[data-ready]')
  if (s.bottom) await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
  await page.waitForTimeout(1800)
  const file = path.join(OUT, `${s.name}.png`)
  await page.screenshot({ path: file, clip: s.clip ? { x: 0, y: 0, width: s.width, height: s.clip } : undefined })
  await context.close()
  return { file, problems }
}

async function difference(a: string, b: string) {
  const load = (f: string) => sharp(f).removeAlpha().raw().toBuffer({ resolveWithObject: true })
  const [x, y] = await Promise.all([load(a), load(b)])
  if (x.info.width !== y.info.width || x.info.height !== y.info.height) return 'different sizes'
  const n = x.info.width * x.info.height
  let sum = 0
  let over8 = 0
  let over24 = 0
  for (let i = 0; i < n * 3; i += 3) {
    const d = (Math.abs(x.data[i] - y.data[i]) + Math.abs(x.data[i + 1] - y.data[i + 1]) + Math.abs(x.data[i + 2] - y.data[i + 2])) / 3
    sum += d
    if (d > 8) over8++
    if (d > 24) over24++
  }
  return `mean ${(sum / n).toFixed(2)} of 255, over 8: ${((100 * over8) / n).toFixed(2)}%, over 24: ${((100 * over24) / n).toFixed(2)}%`
}

async function main() {
  const browser = await chromium.launch({ channel: 'chrome' })
  let failed = false
  for (const s of SHOTS) {
    const { file, problems } = await take(browser, s)
    let line = `${s.name}: ${problems.length ? `PROBLEMS ${JSON.stringify(problems)}` : 'no errors'}`
    if (problems.length) failed = true
    if (OTHER) {
      const other = path.join(OTHER, `${s.name}.png`)
      line += existsSync(other) ? ` | against the other folder: ${await difference(file, other)}` : ' | nothing to compare with'
    }
    console.log(line)
  }
  await browser.close()
  if (failed) process.exit(1)
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
