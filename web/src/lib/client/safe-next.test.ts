import { describe, expect, it } from 'vitest'
import { safeNext } from './safe-next'

const O = 'https://vault.example'
const BS = String.fromCharCode(92) // a backslash

describe('safeNext', () => {
  it('keeps same-origin paths, queries and hashes', () => {
    expect(safeNext('/saved/skills?x=1#top', O)).toBe('/saved/skills?x=1#top')
    expect(safeNext('/', O)).toBe('/')
  })
  it('refuses anything that could leave the origin', () => {
    const bad = [`/${BS}example.com`, '//example.com', 'https://example.com', 'javascript:alert(1)', '/\t/example.com', '/\n/example.com', `/a${BS}b`, '', null, undefined]
    for (const b of bad) expect(safeNext(b, O)).toBe('/')
  })
})
