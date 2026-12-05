// Clicks through the UI's interactive parts with the session saved by
// screens.ts (run that first). Prints one line per check and exits 1 if any
// check failed.
//
// THROWAWAY VAULTS ONLY: it edits a note, makes and revokes a share key and
// sends a chat message. It refuses to run unless VAULT_URL is http://localhost:*
// and VAULT_E2E=1, refuses to start if the chat already has messages or jobs,
// and at the end undoes only what it did (the note, its share key, the chat it
// started from empty). Setup: see the top of tests/e2e/guard.ts.
//
//   VAULT_E2E=1 npx tsx tests/e2e/smoke.ts

import { chromium, type Page } from 'playwright-core'
import { e2eStatePath, requireThrowawayVault } from './guard'

const BASE = process.env.VAULT_URL ?? 'http://localhost:3000'
requireThrowawayVault(BASE)
const STATE = e2eStatePath()

async function check(name: string, fn: () => Promise<void>) {
  try {
    await fn()
    console.log(`ok   ${name}`)
  } catch (e) {
    console.log(`FAIL ${name}: ${e instanceof Error ? e.message.split('\n')[0] : e}`)
    process.exitCode = 1
  }
}

async function firstItem(page: Page, q: string) {
  const res = (await (await page.request.get(`${BASE}/api/items?${q}`)).json()) as { items: { id: string; title: string; note: string }[] }
  return res.items[0]
}

async function run() {
  const browser = await chromium.launch({ channel: 'chrome' })
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, storageState: STATE })
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: BASE })
  const page = await ctx.newPage()

  // Start from a quiet chat, so everything in it afterwards is ours to clear
  const before = (await (await page.request.get(`${BASE}/api/chat`)).json()) as { messages: unknown[]; jobs: unknown[] }
  if (before.messages.length > 0 || before.jobs.length > 0) {
    throw new Error('The chat already has messages or jobs. Run against a fresh throwaway vault (PGLITE_DIR=../.data/e2e); nothing was changed.')
  }
  const keyIds = async () => ((await (await page.request.get(`${BASE}/api/devices`)).json()) as { keys: { id: string }[] }).keys.map((k) => k.id)
  const keysBefore = new Set(await keyIds())
  let noted: { id: string; note: string } | null = null

  await check('note saves on an item page', async () => {
    const item = await firstItem(page, 'world=saved&kind=website')
    noted = { id: item.id, note: item.note }
    await page.goto(`${BASE}/item/${item.id}`)
    const note = `smoke note ${Date.now()}`
    await page.fill('.note-editor textarea', note)
    await page.click('.note-editor button[type="submit"]')
    await page.locator('.note-editor__status', { hasText: 'Saved' }).waitFor({ timeout: 5000 })
    const after = await firstItem(page, `world=saved&kind=website&q=${encodeURIComponent(note)}`)
    if (!after || after.id !== item.id) throw new Error('note not stored')
  })

  await check('Copy for Claude puts markdown on the clipboard', async () => {
    await page.goto(`${BASE}/saved/websites`)
    await page.click('.phead__actions button')
    await page.locator('.phead__actions button[data-copied]').waitFor({ timeout: 3000 })
    const text = await page.evaluate(() => navigator.clipboard.readText())
    if (!text.startsWith('## Saved websites')) throw new Error(`clipboard: ${text.slice(0, 40)}`)
  })

  await check('share key: create shows it once, revoke removes it', async () => {
    await page.goto(`${BASE}/devices`)
    await page.fill('.keymaker input', 'Smoke key')
    await page.click('.keymaker button[type="submit"]')
    const key = await page.locator('.keyshow__key').textContent({ timeout: 5000 })
    if (!key?.startsWith('vk_')) throw new Error(`key looks wrong: ${key}`)
    await page.click('.keyshow button:has-text("Done")')
    const row = page.locator('.drow', { hasText: 'Smoke key' })
    await row.locator('button:has-text("Revoke")').click()
    await row.locator('button:has-text("Revoke")').click()
    await row.waitFor({ state: 'detached', timeout: 8000 })
  })

  await check('Ctrl+K opens Search', async () => {
    await page.goto(`${BASE}/mine/repos`)
    // The shortcut is wired once the page has hydrated
    await page.waitForLoadState('networkidle')
    await page.keyboard.press('Control+k')
    await page.waitForURL(`${BASE}/search`, { timeout: 5000 })
    await page.fill('#search-box', 'finch')
    await page.waitForURL(/q=finch/, { timeout: 5000 })
    await page.locator('.results-world').first().waitFor()
  })

  await check('chat: Add to vault opens it, Enter sends a question, the turn appears and waits for the helper', async () => {
    await page.goto(`${BASE}/saved/skills`)
    // The chat is closed until he asks for it
    if ((await page.locator('.dock').count()) === 0) await page.click('.bar__add')
    const text = `smoke question ${Date.now()}`
    await page.fill('.dock textarea', text)
    await page.press('.dock textarea', 'Enter')
    await page.locator('.dock .bubble', { hasText: text }).waitFor({ timeout: 5000 })
    await page.locator('.dock .step[data-state="active"]').last().waitFor({ timeout: 5000 })
  })

  await check('chat closes, stays closed after reload, and the bar button brings it back', async () => {
    await page.click('.dock button[aria-label="Hide the chat"]')
    await page.locator('.dock').waitFor({ state: 'detached', timeout: 5000 })
    await page.reload()
    await page.waitForLoadState('networkidle')
    if ((await page.locator('.dock').count()) !== 0) throw new Error('the chat came back after a reload')
    await page.click('.bar__add')
    await page.locator('.dock .chat').waitFor()
    await page.reload()
    await page.locator('.dock .chat').waitFor({ timeout: 5000 })
    await page.click('.dock button[aria-label="Hide the chat"]')
    await page.locator('.dock').waitFor({ state: 'detached', timeout: 5000 })
  })

  await check('medium width: chat slides over from the Add to vault button', async () => {
    await page.setViewportSize({ width: 1100, height: 800 })
    await page.goto(`${BASE}/`)
    await page.click('.bar__add')
    await page.locator('.dock[data-drawer] textarea').waitFor({ state: 'visible', timeout: 5000 })
    if ((await page.locator('.dock[data-drawer][role="dialog"][aria-modal="true"]').count()) !== 1) throw new Error('drawer is not a modal dialog')
    if ((await page.locator('main[inert]').count()) !== 1) throw new Error('the page behind the drawer is not inert')
    await page.keyboard.press('Escape')
    await page.locator('.dock[data-drawer]').waitFor({ state: 'detached', timeout: 5000 })
    if (!(await page.evaluate(() => document.activeElement?.classList.contains('bar__add')))) throw new Error('focus did not return to the Add to vault button')
  })

  await check('images: a tile opens the viewer in the page, Back closes it', async () => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto(`${BASE}/saved/images`)
    const image = await firstItem(page, 'world=saved&kind=image')
    await page.goto(`${BASE}/saved/images?view=${image.id}`)
    await page.getByRole('button', { name: /close/i }).first().waitFor({ timeout: 5000 })
    await page.keyboard.press('Escape')
    await page.waitForURL((u) => !u.searchParams.has('view'), { timeout: 5000 })
  })

  // Undo exactly what this run did
  if (noted) await page.request.patch(`${BASE}/api/items/${(noted as { id: string }).id}`, { data: { note: (noted as { note: string }).note } })
  for (const id of await keyIds()) if (!keysBefore.has(id)) await page.request.delete(`${BASE}/api/keys/${id}`)
  await page.request.delete(`${BASE}/api/chat`) // the chat was empty when we began
  await browser.close()
}

run().catch((e) => {
  console.error(e)
  process.exit(1)
})
