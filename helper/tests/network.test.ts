import { afterEach, expect, test, vi } from 'vitest'
import { assertPublicUrl, fetchPublic } from '../src/network'
import { classify } from '../src/jobs/classify'
import { downloadImage } from '../src/jobs/image'
import { captureWebsite } from '../src/jobs/website'
import { chromium } from 'playwright-core'
vi.mock('node:dns/promises', () => ({ lookup: vi.fn(async (host: string) => [{ address: host === 'mixed.example' ? '10.1.2.3' : '93.184.216.34', family: 4 }, { address: '2606:4700::1111', family: 6 }]) }))
afterEach(() => vi.restoreAllMocks())
test.each(['127.0.0.1','127.1','10.0.0.1','172.16.0.1','172.31.255.255','192.168.1.1','169.254.169.254','100.64.0.1','100.127.255.255','0.0.0.0','[::]','[::1]','[fc00::1]','[fd12::1]','[fe80::1]','[::ffff:127.0.0.1]','thing.local','thing.internal','thing.localhost','localhost','mixed.example'])('blocks private URL %s', async host => {
  await expect(assertPublicUrl(`https://${host}/`)).rejects.toThrow()
})
test.each(['file:///etc/passwd','ftp://example.com','https://u:p@example.com'])('blocks scheme or credentials %s', async url => { await expect(assertPublicUrl(url)).rejects.toThrow() })
test('allows public v4/v6 and resolves all DNS answers', async () => {
  await expect(assertPublicUrl('https://example.com')).resolves.toBeInstanceOf(URL)
  await expect(assertPublicUrl('https://[2606:4700::1111]')).resolves.toBeInstanceOf(URL)
})
test('classification and download do not follow redirects into a private host', async () => {
  const fetcher = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('', { status: 302, headers: { location: 'http://169.254.169.254/latest' } }))
  await expect(classify('https://public.example/x')).rejects.toThrow()
  await expect(downloadImage('https://public.example/image', 'tests/.tmp/network')).rejects.toThrow()
  expect(fetcher).toHaveBeenCalledTimes(2)
  expect(fetcher.mock.calls.every(([, init]) => init?.redirect === 'manual')).toBe(true)
})
test('public redirects stop after five hops', async () => {
  const fetcher = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('', { status: 302, headers: { location: 'https://public.example/again' } }))
  await expect(fetchPublic('https://public.example/')).rejects.toThrow(/redirect/i)
  expect(fetcher).toHaveBeenCalledTimes(6)
})
test('website blocks service workers and guards every subrequest, closes on overall timeout', async () => {
  let handler: any
  const close = vi.fn(async () => {})
  const context = { addInitScript: vi.fn(async () => {}), route: vi.fn(async (_: string, h: any) => { handler = h }), newPage: vi.fn(async () => new Promise(() => {})) }
  const launch = vi.spyOn(chromium, 'launch').mockResolvedValue({ newContext: vi.fn(async (opts: any) => { expect(opts.serviceWorkers).toBe('block'); return context }), close } as any)
  await expect(captureWebsite('https://public.example', 'tests/.tmp/network', { timeoutMs: 40 })).rejects.toThrow(/took too long|timed out/i)
  expect(close).toHaveBeenCalled()
  for (const url of ['file:///secret','http://127.0.0.1','http://thing.internal']) {
    const abort = vi.fn(async () => {}); const proceed = vi.fn(async () => {})
    await handler({ request: () => ({ url: () => url }), abort, continue: proceed })
    expect(abort).toHaveBeenCalled(); expect(proceed).not.toHaveBeenCalled()
  }
  expect(launch).toHaveBeenCalledWith(expect.objectContaining({ env: expect.not.objectContaining({ VAULT_HELPER_TOKEN: expect.anything() }) }))
})
test('website overall deadline includes a stuck launch and closes a browser arriving after timeout', async () => {
  let release: (value:any)=>void=()=>{}
  vi.spyOn(chromium,'launch').mockImplementation(()=>new Promise(resolve=>{release=resolve}) as any)
  await expect(captureWebsite('https://public.example','tests/.tmp/network',{timeoutMs:30})).rejects.toThrow(/took too long|timed out/)
  const close=vi.fn(async()=>{});release({close})
  await new Promise(r=>setTimeout(r,10));expect(close).toHaveBeenCalled()
})

test('website capture defines a no-op __name in pages (tsx keepNames would otherwise break page.evaluate)', async () => {
  const addInitScript = vi.fn(async () => {})
  const context = { addInitScript, route: vi.fn(async () => {}), newPage: vi.fn(async () => new Promise(() => {})) }
  vi.spyOn(chromium, 'launch').mockResolvedValue({ newContext: vi.fn(async () => context), close: vi.fn(async () => {}) } as any)
  await expect(captureWebsite('https://public.example', 'tests/.tmp/network2', { timeoutMs: 40, guard: async (raw: string) => new URL(raw) })).rejects.toThrow()
  expect(String((addInitScript.mock.calls[0] as any)[0].content)).toContain('__name')
})
