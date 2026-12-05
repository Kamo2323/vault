import { chromium, type Browser } from 'playwright-core'
import { mkdir } from 'node:fs/promises'
import path from 'node:path'
import { assertPublicUrl } from '../network'
import { childEnv } from '../process'
export interface WebsiteCapture { desktop: string; mobile: string; palette: string[]; fonts: string[]; title: string; text: string }
export async function captureWebsite(url: string, dir: string, opts: { guard?: typeof assertPublicUrl; timeoutMs?: number; signal?: AbortSignal } = {}): Promise<WebsiteCapture> {
  const guard = opts.guard ?? assertPublicUrl
  let browser: Browser | undefined
  let stopped=false
  let timer: ReturnType<typeof setTimeout> | undefined
  let rejectDeadline: ((error: Error)=>void) | undefined
  const abort = () => { stopped=true;void browser?.close().catch(() => {});rejectDeadline?.(new Error('Website timed out.')) }
  opts.signal?.addEventListener('abort', abort, { once: true })
  const deadline=new Promise<never>((_,reject)=>{rejectDeadline=reject;timer=setTimeout(abort,opts.timeoutMs ?? 90_000)})
  try {
    if(opts.signal?.aborted) abort()
    return await Promise.race([deadline,(async () => {
    await guard(url)
    if(stopped) throw new Error('Website timed out.')
    await mkdir(dir, { recursive: true })
    browser = await chromium.launch({ channel: 'chrome', headless: true, env: childEnv(), timeout: Math.min(opts.timeoutMs ?? 60_000,60_000) })
    if(stopped) {void browser.close().catch(()=>{});throw new Error('Website timed out.')}
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, serviceWorkers: 'block' })
    // tsx (esbuild keepNames) wraps functions in __name(...); functions sent to page.evaluate
    // then fail in the browser with "__name is not defined". Give pages a no-op __name.
    await context.addInitScript({ content: 'globalThis.__name = globalThis.__name || ((fn) => fn);' })
    // route.continue() lets Chromium follow 3xx redirects internally WITHOUT re-entering this
    // handler, so a public page could bounce us to localhost or the LAN. Instead fetch each
    // request ourselves with redirects off, guard every Location, and hand the browser the raw
    // response: when it follows a redirect, the new request comes back through this handler.
    await context.route('**/*', async route => {
      try {
        const requestUrl = route.request().url()
        await guard(requestUrl)
        const response = await route.fetch({ maxRedirects: 0, timeout: 20_000 })
        const location = response.status() >= 300 && response.status() < 400 ? response.headers()['location'] : undefined
        if (location) await guard(new URL(location, requestUrl).href)
        await route.fulfill({ response })
      } catch { await route.abort().catch(() => {}) }
    })
    const page = await context.newPage()
    page.setDefaultTimeout(5000); page.setDefaultNavigationTimeout(30_000)
    await page.goto(url, { waitUntil: 'domcontentloaded' })
    const cookie = page.getByRole('button', { name: /accept all|accept|agree|got it|allow all|reject all/i })
    for (const button of await cookie.all()) { if (await button.isVisible()) { try { await button.click({ timeout: 1500 }) } catch {} break } }
    // Promo / newsletter modals ("80% off!") would end up on the cover: try Escape, then a
    // visible close button inside a dialog or one labelled close/dismiss.
    await page.keyboard.press('Escape').catch(() => {})
    const closer = page.locator('[role="dialog"] button[aria-label*="close" i], [role="dialog"] button[aria-label*="dismiss" i], button[aria-label="Close"], button[aria-label="close"], [aria-modal="true"] button:has-text("×")')
    for (const button of await closer.all().catch(() => [])) { if (await button.isVisible().catch(() => false)) { await button.click({ timeout: 1500 }).catch(() => {}); break } }
    // Give fonts and first paint a bounded chance to settle without waiting for ad networks.
    await page.evaluate(() => Promise.race([document.fonts.ready, new Promise(r => setTimeout(r, 1500))]))
    // Many design sites fade content in after load: give the network and first paint up to 4 s more.
    await page.waitForLoadState('networkidle', { timeout: 4000 }).catch(() => {})
    await page.waitForTimeout(1200)
    const info = await page.evaluate(() => {
      const colors = new Map<string, number>(); const fonts = new Set<string>()
      const hex = (raw: string) => { const n = raw.match(/[\d.]+/g)?.map(Number); if (!n || n.length < 3 || (n[3] !== undefined && n[3] < .2)) return null; return '#' + n.slice(0, 3).map(x => Math.round(x).toString(16).padStart(2,'0')).join('') }
      for (const el of Array.from(document.querySelectorAll('body, body *')).slice(0, 5000)) {
        const r = el.getBoundingClientRect(); const area = Math.max(0, Math.min(r.right, innerWidth) - Math.max(0, r.left)) * Math.max(0, Math.min(r.bottom, innerHeight) - Math.max(0, r.top))
        if (!area) continue
        const s = getComputedStyle(el); if (s.visibility === 'hidden' || s.display === 'none' || s.opacity === '0') continue
        for (const raw of [s.backgroundColor, s.color]) { const color = hex(raw); if (color) colors.set(color, (colors.get(color) ?? 0) + area) }
        if (el.matches('h1,h2,p,button')) { const family = s.fontFamily.split(',')[0].replace(/["']/g, '').trim(); if (family) fonts.add(family) }
      }
      return { palette: [...colors].sort((a,b) => b[1]-a[1]).slice(0, 6).map(([c]) => c), fonts: [...fonts].slice(0, 10), title: document.title, text: document.body.innerText.slice(0, 14_000) }
    })
    // Late promo modals: hide open dialogs (their outermost fixed container) and dimmed
    // full-screen backdrops right before capturing. Fixed headers and opaque fixed hero
    // backgrounds are left alone.
    await page.keyboard.press('Escape').catch(() => {})
    await page.evaluate(() => {
      const vw = innerWidth, vh = innerHeight
      const hide = (el: Element) => (el as HTMLElement).style.setProperty('display', 'none', 'important')
      const covers = (el: Element, share: number) => { const r = el.getBoundingClientRect(); return r.width * r.height > vw * vh * share }
      for (const dlg of Array.from(document.querySelectorAll('[role="dialog"], [aria-modal="true"], dialog[open]'))) {
        if (!covers(dlg, 0.12)) continue
        let top: Element = dlg
        for (let p = dlg.parentElement; p && p !== document.body; p = p.parentElement) if (getComputedStyle(p).position === 'fixed') top = p
        hide(top)
      }
      for (const el of Array.from(document.querySelectorAll('body *'))) {
        const s = getComputedStyle(el)
        if (s.position !== 'fixed' || !covers(el, 0.6)) continue
        const alpha = s.backgroundColor.match(/rgba\([^)]*,\s*([\d.]+)\)/)?.[1]
        if (alpha !== undefined && Number(alpha) > 0 && Number(alpha) < 0.95) hide(el)
      }
      document.documentElement.style.overflow = 'auto'; document.body.style.overflow = 'auto'
    }).catch(() => {})
    await page.waitForTimeout(300)
    const desktop = path.join(dir, 'screenshot-desktop.jpg'); await page.screenshot({ path: desktop, type: 'jpeg', quality: 78 })
    await page.setViewportSize({ width: 390, height: 844 })
    const mobile = path.join(dir, 'screenshot-mobile.jpg'); await page.screenshot({ path: mobile, type: 'jpeg', quality: 78 })
    return { desktop, mobile, ...info }
    })()])
  } catch (e) {
    const firstLine = String((e as Error)?.message ?? e).split(/\r?\n/)[0].trim().slice(0, 200)
    console.warn(`website capture failed: ${firstLine}`)
    throw new Error('This website blocked the screenshot or took too long to load. Please try again.')
  }
  finally { clearTimeout(timer); opts.signal?.removeEventListener('abort', abort); void browser?.close().catch(() => {}) }
}
