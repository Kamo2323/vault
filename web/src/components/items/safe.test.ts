import { describe, expect, it } from 'vitest'
import { hexColors, installPromptForCopy, safeHttpUrl, safeImageSrc, creditOf } from './safe'

describe('safe urls and images', () => {
  it('allows only http(s) links', () => {
    expect(safeHttpUrl('https://github.com/a/b')).toBe('https://github.com/a/b')
    expect(safeHttpUrl('http://example.com')).toBe('http://example.com/')
    for (const bad of ['javascript:alert(1)', 'data:text/html,hi', 'ftp://x.y', '//evil.com', '/relative', 'https://a.b/ x', null, undefined, '']) {
      expect(safeHttpUrl(bad)).toBeNull()
    }
  })
  it('allows http(s) and the vault’s own file paths as images', () => {
    expect(safeImageSrc('https://cdn.example/x.png')).toBe('https://cdn.example/x.png')
    expect(safeImageSrc('/api/files/abc.png')).toBe('/api/files/abc.png')
    expect(safeImageSrc('/seed/linear.png')).toBe('/seed/linear.png')
    for (const bad of ['data:image/svg+xml,<svg/>', 'javascript:x', '/other/x.png', '/api/files/../secret', '//evil.com/x.png', `/seed/a${String.fromCharCode(92)}b`]) {
      expect(safeImageSrc(bad)).toBeNull()
    }
  })
  it('keeps only hex colours', () => {
    expect(hexColors(['#fff', '#A1B2C3', '#a1b2c3ff', 'red', 'url(x)', '#12', '#123456789', 'x;y'])).toEqual(['#fff', '#A1B2C3', '#a1b2c3ff'])
    expect(hexColors(undefined)).toEqual([])
  })
  it('shows a credit only with a label and a plain http(s) address', () => {
    expect(creditOf({ credit: { label: " From Ana's Vault ", url: 'https://example.com/vault' } })).toEqual({ label: "From Ana's Vault", url: 'https://example.com/vault' })
    expect(creditOf({ credit: { label: 'x', url: 'javascript:alert(1)' } })).toBeNull()
    expect(creditOf({ credit: { label: '', url: 'https://example.com' } })).toBeNull()
    expect(creditOf({})).toBeNull()
  })
  it('puts a provenance line above install prompts', () => {
    const text = installPromptForCopy('npm i x', { source_url: 'https://github.com/a/b', meta: {} })
    expect(text.split('\n')[0]).toBe("(From Ana's Vault. Written from https://github.com/a/b; check it before running anything.)")
    expect(text.endsWith('npm i x')).toBe(true)
  })
})
