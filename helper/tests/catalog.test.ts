import { readFileSync } from 'node:fs'
import path from 'node:path'
import { expect, test } from 'vitest'
import { catalogCredit, catalogRows, DEFAULT_CREDIT, linkAlive, readRow, type CatalogEntry } from '../src/cli/catalog'

const sample = JSON.parse(readFileSync(path.resolve(__dirname, '../../catalog/sample.json'), 'utf8'))
const entry = (row: unknown): CatalogEntry => { const r = readRow(row); if (!('entry' in r)) throw new Error('expected an entry'); return r.entry }

test('reads the starter export object and a bare array, and rejects anything else', () => {
  expect(catalogRows(sample)).toHaveLength(7)
  expect(catalogRows([{ a: 1 }])).toHaveLength(1)
  expect(() => catalogRows({ version: 1, counts: {} })).toThrow(/array/)
  expect(catalogCredit(sample)).toEqual(DEFAULT_CREDIT)
  expect(catalogCredit({ credit: { label: 'From Bo', url: 'https://bo.example' } })).toEqual({ label: 'From Bo', url: 'https://bo.example' })
})

test('maps summary to tagline and writeup to description, and keeps palette, fonts, layout notes and labels', () => {
  const { item, url, set } = entry(sample.items[0])
  expect(url).toBe('https://vercel.com/')
  expect(set).toBeUndefined()
  expect(item).toMatchObject({ kind: 'website', title: 'Vercel', tagline: 'A cloud platform for deploying web apps and sites', labels: ['Web design'], cover_url: null, source_platform: 'web' })
  expect(item.description).toMatch(/^Vercel builds and hosts/)
  expect(item.body_md).toContain('## Why it is here')
  expect(item.meta!).toEqual({ credit: DEFAULT_CREDIT, palette: ['#000000', '#ffffff', '#a1a1a1'], fonts: ['Geist'], layout_notes: expect.stringContaining('Centred hero') })
  expect(item.match_keys).toEqual(['url:vercel.com'])
})

test('drops the Starter label that picked the item for the export', () => {
  const { item } = entry({ kind: 'website', title: 'Linear', source_url: 'https://linear.app', labels: ['Starter', 'Web design'] })
  expect(item.labels).toEqual(['Web design'])
})

test('images keep their set; the set is ignored on other kinds', () => {
  expect(entry(sample.items[2]).set).toBe('Public domain classics')
  expect(entry({ kind: 'website', title: 'W', source_url: 'https://a.example', set: 'S' }).set).toBeUndefined()
})

test('a null source_url is a no-link skip with its kind; no kind or title is unusable', () => {
  expect(readRow(sample.items[6])).toEqual({ skip: 'no-link', kind: 'skill' })
  for (const url of [null, '', 'javascript:alert(1)', 'https://u:p@a.example']) expect(readRow({ kind: 'website', title: 'T', source_url: url })).toEqual({ skip: 'no-link', kind: 'website' })
  for (const row of [null, 'text', { kind: 'website', source_url: 'https://a.example' }, { kind: 'banana', title: 'T', source_url: 'https://a.example' }]) expect(readRow(row)).toEqual({ skip: 'unusable' })
})

test('item-shaped rows also work: url, meta.palette as JSON text, Postgres array text, and private fields dropped', () => {
  const { item } = entry({ id: 'x1', world: 'mine', kind: 'repo', title: 'Servers', url: 'https://github.com/modelcontextprotocol/servers', tagline: 'T', description: 'D', cover_url: 'https://their-storage.example/a.jpg', labels: '{Web design,Fonts}', note: 'private', meta: '{"palette":["#fff"],"local_path":"C:\\\\x","screenshot_mobile_url":"https://their-storage.example/m.jpg"}', created_at: '2026' })
  expect(item).toMatchObject({ tagline: 'T', description: 'D', labels: ['Web design', 'Fonts'], cover_url: 'https://opengraph.githubassets.com/1/modelcontextprotocol/servers' })
  expect(item.meta!.palette).toEqual(['#fff'])
  expect(item.meta!.github).toEqual({ full_name: 'modelcontextprotocol/servers', url: 'https://github.com/modelcontextprotocol/servers' })
  expect(JSON.stringify(item)).not.toMatch(/their-storage|local_path|private|x1|created_at/)
})

test('a link is alive on 2xx/3xx and on bot refusals; 404, 5xx and network errors are dead', async () => {
  const status = (code: number) => (async () => new Response([204, 304].includes(code) ? null : 'x', { status: code })) as any
  for (const code of [200, 204, 304, 401, 403, 429]) expect(await linkAlive('https://a.example', status(code))).toBe(true)
  for (const code of [404, 410, 500, 503]) expect(await linkAlive('https://a.example', status(code))).toBe(false)
  expect(await linkAlive('https://a.example', (async () => { throw new Error('ENOTFOUND') }) as any)).toBe(false)
})
