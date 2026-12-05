// Checks the living Home painting (components/art/LivingDusk) on the local test
// site, with the session saved by screens.ts. Read-only. Prints one line per
// check and exits 1 if any failed.
//
//   npx tsx tests/e2e/living-check.ts [folder for the shots]
//   VAULT_BUILT=1 npx tsx tests/e2e/living-check.ts     against the production build (`next start`)

import { chromium, type Browser, type BrowserContextOptions, type Page } from 'playwright-core'
import { mkdirSync } from 'node:fs'
import path from 'node:path'
import { e2eStatePath } from './guard'

const BASE = process.env.VAULT_URL ?? 'http://localhost:3000'
if (!/^http:\/\/localhost:\d+$/.test(BASE)) throw new Error('Local test site only')
const OUT = process.argv[2] ? path.resolve(process.argv[2]) : null
if (OUT) mkdirSync(OUT, { recursive: true })

let failed = false
function check(name: string, ok: boolean, detail = '') {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? `: ${detail}` : ''}`)
  if (!ok) failed = true
}

/** What the painting is doing right now, read from the page. */
function read() {
  const art = document.querySelector<HTMLElement>('.dusk-live')!
  const canvases = Array.from(art.querySelectorAll('canvas'))
  const bytes = canvases.reduce((n, c) => n + c.width * c.height * 4, 0)
  const stars = art.querySelector<HTMLCanvasElement>('.dusk-live__stars')!
  const px = stars.getContext('2d')!.getImageData(0, 0, stars.width, stars.height).data
  let lit = 0
  for (let i = 3; i < px.length; i += 4) if (px[i] > 0) lit++
  const strips = Array.from(art.querySelectorAll<HTMLElement>('.dusk-live__strip'))
  const dpr = Math.min(window.devicePixelRatio || 1, 2)
  const W = Math.max(art.clientWidth, 1000)
  return {
    playing: art.dataset.playing === 'true',
    megabytes: Math.round(bytes / 1048576),
    // What DuskArt's three full canvases take at this size
    stillMegabytes: Math.round((3 * W * 1120 * dpr * dpr * 4) / 1048576),
    blank: canvases.filter((c) => c.width === 300 && c.height === 150).length,
    lit,
    states: document.getAnimations().map((a) => a.playState),
    rates: document.getAnimations().map((a) => a.playbackRate),
    at: performance.now(),
    starCss: parseFloat(stars.style.width),
    mistDisplay: Array.from(art.querySelectorAll<HTMLElement>(".dusk-live__mist")).map((m) => getComputedStyle(m).display),
    stretch: getComputedStyle(art.querySelector<HTMLElement>(".dusk-art__stack")!).transform,
    // high clouds, low clouds, back mist, front mist
    drift: strips.map((el) => new DOMMatrix(getComputedStyle(el).transform).m41),
    mist: Array.from(art.querySelectorAll<HTMLElement>('.dusk-live__mist')).map((m) => Number(getComputedStyle(m).opacity)),
    mistPixels: Array.from(art.querySelectorAll<HTMLCanvasElement>('.dusk-live__mist canvas')).reduce((n, c) => n + c.width * c.height, 0),
    lean: Array.from(art.querySelectorAll<HTMLElement>('.dusk-art__layer > .dusk-live__box')).map((l) => l.style.transform),
    dials: !!document.querySelector('.lab'),
  }
}

async function open(browser: Browser, options: BrowserContextOptions, url = '/') {
  const context = await browser.newContext({ storageState: e2eStatePath(), ...options })
  const page = await context.newPage()
  const problems: string[] = []
  page.on('console', (m) => {
    // A thumbnail that fails to load is the test vault's business, not the painting's
    if (m.type() === 'error' && !m.text().startsWith('Failed to load resource')) problems.push(m.text().slice(0, 200))
  })
  page.on('pageerror', (e) => problems.push(e.message.slice(0, 200)))
  await page.goto(`${BASE}${url}`)
  await page.waitForSelector('.dusk-live[data-ready]')
  return { context, page, problems }
}

const shot = async (page: Page, name: string, clip?: { x: number; y: number; width: number; height: number }) => {
  if (OUT) await page.screenshot({ path: path.join(OUT, `${name}.png`), clip })
}

async function main() {
  const browser = await chromium.launch({ channel: 'chrome' })

  // Desktop
  {
    const { context, page, problems } = await open(browser, { viewport: { width: 1440, height: 900 } })
    await page.waitForTimeout(2600)
    const a = await page.evaluate(read)
    await shot(page, 'desktop-a', { x: 0, y: 0, width: 1440, height: 760 })
    await page.mouse.move(1300, 200)
    await page.waitForTimeout(6000)
    const b = await page.evaluate(read)
    await shot(page, 'desktop-b', { x: 0, y: 0, width: 1440, height: 760 })
    check('desktop: no errors on the page', problems.length === 0, JSON.stringify(problems))
    check('desktop: playing', a.playing)
    check('desktop: every canvas is painted', a.blank === 0, `${a.blank} blank`)
    check('desktop: stars are drawn', a.lit > 500, `${a.lit} px lit`)
    check('desktop: six animations running', a.states.length === 6 && a.states.every((s) => s === 'running'), a.states.join(','))
    check('desktop: clouds and mist drift left', b.drift.length === 4 && b.drift.every((x, i) => x < a.drift[i] - 3), `${a.drift.map((x) => x.toFixed(1))} then ${b.drift.map((x) => x.toFixed(1))}`)
    const secs = (b.at - a.at) / 1000
    const high = (a.drift[0] - b.drift[0]) / secs
    const low = (a.drift[1] - b.drift[1]) / secs
    check('desktop: clouds at 3x his speed (high about 13.8 px/s, low about 6.6)', Math.abs(high - 13.8) < 1 && Math.abs(low - 6.6) < 0.6, `high ${high.toFixed(1)}, low ${low.toFixed(1)} px/s`)
    check('desktop: every animation plays at rate 1 (so iPhone browsers keep it off the main thread)', a.rates.every((r) => r === 1), a.rates.join(','))
    check('desktop: the star canvas spans the page', a.starCss === 1440, `${a.starCss}px`)
    check('desktop: mist shown faintly (0.3 setting is 0.15)', a.mist.every((o) => Math.abs(o - 0.15) < 0.01), a.mist.join(','))
    check('desktop: the layers lean with the mouse', b.lean.length === 3 && b.lean.every((t) => t.startsWith('translate3d')), b.lean.join(' | '))
    check('desktop: no dials', !a.dials)
    check('desktop: canvas memory', true, `${a.megabytes} MB (the still painting: ${a.stillMegabytes} MB)`)

    // Out of view it stops; back in view it carries on
    await page.evaluate(() => window.scrollTo(0, 2400))
    await page.waitForTimeout(700)
    const away = await page.evaluate(read)
    check('scrolled away: paused', !away.playing && away.states.every((s) => s === 'paused'), away.states.join(','))
    await page.evaluate(() => window.scrollTo(0, 0))
    await page.waitForTimeout(700)
    const back = await page.evaluate(read)
    check('scrolled back: playing again', back.playing && back.states.every((s) => s === 'running'))

    // The window grows: the painting repaints wider, and nothing is left stretched, blank or stopped
    await page.setViewportSize({ width: 1800, height: 900 })
    await page.waitForTimeout(1600)
    const wide = await page.evaluate(read)
    check('window grown to 1800: repainted, playing, clouds carried on', wide.playing && wide.blank === 0 && wide.stretch === 'none' && wide.starCss === 1800 && wide.states.every((s) => s === 'running') && wide.drift[0] < back.drift[0], `stretch ${wide.stretch}, stars ${wide.starCss}px, drift ${wide.drift.map((x) => x.toFixed(0))}`)
    // And narrows again: the same picture stays, its middle shows, the star canvas follows
    await page.setViewportSize({ width: 1200, height: 900 })
    await page.waitForTimeout(600)
    const narrow = await page.evaluate(read)
    check('window narrowed to 1200: same painting, star canvas follows what is in view', narrow.playing && narrow.stretch === 'none' && narrow.starCss === 1280 && narrow.lit > 500, `stars ${narrow.starCss}px, ${narrow.lit} px lit`)
    check('desktop, after all that: no errors', problems.length === 0, JSON.stringify(problems))
    await context.close()
  }

  // A 2x screen: the heavy case for memory
  {
    const { context, page, problems } = await open(browser, { viewport: { width: 1920, height: 1000 }, deviceScaleFactor: 2 })
    await page.waitForTimeout(2600)
    const a = await page.evaluate(read)
    await shot(page, 'wide-2x', { x: 0, y: 0, width: 1920, height: 760 })
    check('1920 at 2x: no errors', problems.length === 0, JSON.stringify(problems))
    check('1920 at 2x: playing, all painted', a.playing && a.blank === 0)
    check('1920 at 2x: no more canvas memory than the still painting', a.megabytes <= a.stillMegabytes, `${a.megabytes} MB (the still painting: ${a.stillMegabytes} MB)`)
    await context.close()
  }

  // Reduced motion: today's painting, held still
  {
    const { context, page, problems } = await open(browser, { viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' })
    await page.waitForTimeout(1500)
    const a = await page.evaluate(read)
    await page.waitForTimeout(1500)
    const b = await page.evaluate(read)
    check('reduced motion: no errors', problems.length === 0, JSON.stringify(problems))
    check('reduced motion: not playing, all paused', !a.playing && a.states.every((s) => s === 'paused'), a.states.join(','))
    check('reduced motion: nothing has moved', a.drift.every((x) => x === 0) && b.drift.every((x) => x === 0), b.drift.join(','))
    check('reduced motion: no mist', a.mist.every((o) => o === 0), a.mist.join(','))
    await context.close()
  }

  // A phone: clouds, stars and glow; no mist
  {
    const { context, page, problems } = await open(browser, { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true })
    await page.waitForTimeout(2600)
    const a = await page.evaluate(read)
    await shot(page, 'phone')
    check('phone: no errors', problems.length === 0, JSON.stringify(problems))
    check('phone: playing, all painted', a.playing && a.blank === 0)
    check('phone: no mist painted or shown, its layers taken out', a.mistPixels <= 4 && a.mist.every((o) => o === 0) && a.mistDisplay.every((d) => d === 'none'), `${a.mistPixels} px, opacity ${a.mist.join(',')}, display ${a.mistDisplay.join(',')}`)
    check('phone: the star canvas covers only what is in view', a.starCss === 390 + 80 && a.lit > 150, `${a.starCss}px wide, ${a.lit} px lit`)
    check('phone: clouds and glow running, mist paused', a.states.filter((s) => s === 'running').length === 4 && a.states.filter((s) => s === 'paused').length === 2, a.states.join(','))
    check('phone: no more canvas memory than the still painting', a.megabytes <= a.stillMegabytes, `${a.megabytes} MB (the still painting: ${a.stillMegabytes} MB)`)
    await context.close()
  }

  // The dials are a dev-only extra: a production build must ignore ?dials=1
  if (process.env.VAULT_BUILT === '1') {
    const { context, page, problems } = await open(browser, { viewport: { width: 1440, height: 900 } }, '/?dials=1')
    await page.waitForTimeout(2600)
    const a = await page.evaluate(read)
    check('production build: no errors', problems.length === 0, JSON.stringify(problems))
    check('production build: ?dials=1 shows no dials, painting playing', !a.dials && a.playing)
    await context.close()
  } else {
    const { context, page, problems } = await open(browser, { viewport: { width: 1440, height: 900 } }, '/?dials=1')
    await page.waitForSelector('.lab')
    await page.click('.lab .ui-btn')
    await page.click('text=Send one now')
    await page.waitForTimeout(330)
    await shot(page, 'dials-shooting-star', { x: 0, y: 0, width: 1440, height: 760 })
    const a = await page.evaluate(read)
    check('dials: no errors', problems.length === 0, JSON.stringify(problems))
    check('dials: shown with ?dials=1 on the dev server, painting still playing', a.dials && a.playing)
    await context.close()
  }

  await browser.close()
  if (failed) process.exit(1)
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
