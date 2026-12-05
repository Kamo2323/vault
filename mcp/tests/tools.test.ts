import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { Item } from '../../web/src/lib/types'
import {
  searchVault,
  listVault,
  getVaultItem,
  designReferences,
  addToVault,
  readNotebook,
  loadVaultConfig,
  type VaultConfig,
} from '../src/tools'

const mockConfig: VaultConfig = {
  vaultUrl: 'https://vault.example.com',
  helperToken: 'secret-helper-token',
}

function makeItem(overrides: Partial<Item> = {}): Item {
  return {
    id: 'item-1',
    world: 'saved',
    kind: 'skill',
    labels: [],
    title: 'Excalidraw diagrams',
    tagline: 'Turns a prompt into a hand-drawn diagram',
    description: 'Generates clean Excalidraw JSON files from architecture descriptions.',
    body_md: '# Excalidraw diagrams\n\nDetailed documentation here.',
    cover_url: '/api/files/cover-1.png',
    cover_alt: 'Excalidraw cover',
    source_url: 'https://github.com/example/excalidraw-skill',
    source_platform: 'github',
    note: 'Great for system diagrams',
    tags: ['diagrams', 'architecture'],
    meta: {
      install_prompt: 'Install https://github.com/example/excalidraw-skill into my skills.',
    },
    match_keys: ['skill:excalidraw-diagrams'],
    local_key: null,
    graduated_to: null,
    created_at: '2026-11-13T00:00:00.000Z',
    updated_at: '2026-11-13T00:00:00.000Z',
    ...overrides,
  }
}

describe('vault MCP tools', () => {
  const mockFetch = vi.fn<typeof fetch>()

  beforeEach(() => {
    mockFetch.mockReset()
  })

  it('search_vault calls GET /api/helper/items with query, world, kind and bearer token, returning markdown with absolute image URLs', async () => {
    const item = makeItem()
    mockFetch.mockResolvedValueOnce(
      new Response(JSON.stringify({ items: [item] }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
    )

    const result = await searchVault(
      { query: 'diagram', world: 'saved', kind: 'skill' },
      mockConfig,
      mockFetch,
    )

    expect(mockFetch).toHaveBeenCalledTimes(1)
    const [url, init] = mockFetch.mock.calls[0]
    expect(String(url)).toBe(
      'https://vault.example.com/api/helper/items?q=diagram&world=saved&kind=skill&limit=100',
    )
    expect(init?.headers).toMatchObject({
      Authorization: 'Bearer secret-helper-token',
    })
    expect(result).toContain('Excalidraw diagrams')
    expect(result).toContain('https://vault.example.com/api/files/cover-1.png')
    expect(result).toContain('Great for system diagrams')
  })

  it('search_vault caps results at 40 items and appends a "more available" line', async () => {
    const items = Array.from({ length: 45 }, (_, idx) =>
      makeItem({
        id: `item-${idx + 1}`,
        title: `Vault Item ${idx + 1}`,
      }),
    )
    mockFetch.mockResolvedValueOnce(
      new Response(JSON.stringify({ items }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
    )

    const result = await searchVault({ query: 'vault' }, mockConfig, mockFetch)

    expect(result).toContain('Vault Item 1')
    expect(result).toContain('Vault Item 40')
    expect(result).not.toContain('Vault Item 41')
    expect(result.toLowerCase()).toContain('more available')
  })

  it('list_vault calls GET /api/helper/items with world and kind and formats markdown', async () => {
    const repoItem = makeItem({
      id: 'repo-1',
      world: 'mine',
      kind: 'repo',
      title: 'my-project',
      tagline: 'Personal vault for skills, repos, and inspiration',
      cover_url: 'https://opengraph.githubassets.com/1/max/vault',
      meta: {
        local_path: '/home/user/code/my-project',
        stack: ['Next.js', 'TypeScript'],
      },
    })
    mockFetch.mockResolvedValueOnce(
      new Response(JSON.stringify({ items: [repoItem] }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
    )

    const result = await listVault({ world: 'mine', kind: 'repo' }, mockConfig, mockFetch)

    expect(mockFetch).toHaveBeenCalledTimes(1)
    const [url, init] = mockFetch.mock.calls[0]
    expect(String(url)).toBe(
      'https://vault.example.com/api/helper/items?world=mine&kind=repo&limit=100',
    )
    expect(init?.headers).toMatchObject({
      Authorization: 'Bearer secret-helper-token',
    })
    expect(result).toContain('my-project')
    expect(result).toContain('installed on')
    expect(result).toContain('/home/user/code/my-project')
  })

  it('get_vault_item calls GET /api/helper/items/:id and includes the item markdown and body_md', async () => {
    const item = makeItem({
      id: 'skill-42',
      title: 'Playwright Verification',
      body_md: '## What it does\n\nVerifies web layouts automatically.',
    })
    mockFetch.mockResolvedValueOnce(
      new Response(JSON.stringify({ item }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
    )

    const result = await getVaultItem({ id: 'skill-42' }, mockConfig, mockFetch)

    expect(mockFetch).toHaveBeenCalledTimes(1)
    const [url, init] = mockFetch.mock.calls[0]
    expect(String(url)).toBe('https://vault.example.com/api/helper/items/skill-42')
    expect(init?.headers).toMatchObject({
      Authorization: 'Bearer secret-helper-token',
    })
    expect(result).toContain('Playwright Verification')
    expect(result).toContain('Verifies web layouts automatically.')
  })

  it('design_references fetches labelled websites, images and videos with palettes, fonts, layout notes, and screenshot URLs', async () => {
    const website = makeItem({
      id: 'web-1',
      world: 'saved',
      kind: 'website',
      labels: ['Web design'],
      title: 'Linear Method',
      tagline: 'Editorial dark product page',
      cover_url: '/api/files/linear-desktop.png',
      meta: {
        palette: ['#0a0908', '#d7a75e', '#efe9df'],
        fonts: ['Instrument Serif', 'Inter'],
        layout_notes: 'Generous vertical rhythm with hairlines and warm brass highlights.',
        screenshot_mobile_url: '/api/files/linear-mobile.png',
      },
    })
    const image = makeItem({
      id: 'img-1',
      world: 'saved',
      kind: 'image',
      title: 'Brass Typography Specimen',
      tagline: 'High-contrast serif specimen on dark paper',
      cover_url: '/api/files/specimen.png',
      meta: {
        palette: ['#131211', '#ecc88e'],
        layout_notes: 'Sharp editorial headline pairing.',
      },
    })

    mockFetch
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ items: [website] }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ items: [image] }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        }),
      )

    mockFetch.mockResolvedValueOnce(Response.json({ items: [] }))
    const result = await designReferences({ query: 'editorial' }, mockConfig, mockFetch)

    expect(mockFetch).toHaveBeenCalledTimes(3)
    expect(String(mockFetch.mock.calls[0][0])).toBe(
      'https://vault.example.com/api/helper/items?world=saved&kind=website&q=editorial&label=Web+design&limit=100',
    )
    expect(String(mockFetch.mock.calls[1][0])).toBe(
      'https://vault.example.com/api/helper/items?world=saved&kind=image&q=editorial&include_members=1&limit=100',
    )
    expect(result).toContain('Linear Method')
    expect(result).toContain('Brass Typography Specimen')
    expect(result).toContain('#0a0908 #d7a75e #efe9df')
    expect(result).toContain('Instrument Serif, Inter')
    expect(result).toContain('Generous vertical rhythm with hairlines and warm brass highlights.')
    expect(result).toContain('https://vault.example.com/api/files/linear-desktop.png')
    expect(result).toContain('https://vault.example.com/api/files/linear-mobile.png')
  })

  it('add_to_vault posts to POST /api/helper/chat and returns the queued confirmation', async () => {
    mockFetch.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          message: { id: 'm1' },
          agentMessage: { id: 'm2' },
          job: { id: 'job-99', status: 'queued' },
        }),
        {
          status: 200,
          headers: { 'content-type': 'application/json' },
        },
      ),
    )

    const result = await addToVault(
      { url: 'https://github.com/excalidraw/excalidraw', note: 'Love the hand-drawn feel' },
      mockConfig,
      mockFetch,
    )

    expect(mockFetch).toHaveBeenCalledTimes(1)
    const [url, init] = mockFetch.mock.calls[0]
    expect(String(url)).toBe('https://vault.example.com/api/helper/chat')
    expect(init?.method).toBe('POST')
    expect(init?.headers).toMatchObject({
      Authorization: 'Bearer secret-helper-token',
      'Content-Type': 'application/json',
    })
    expect(JSON.parse(String(init?.body))).toEqual({
      text: 'https://github.com/excalidraw/excalidraw Love the hand-drawn feel',
    })
    expect(result).toBe('Queued; the helper will file it shortly')
  })

  it('surfaces a clear error when the vault returns 401', async () => {
    mockFetch.mockResolvedValueOnce(
      new Response(JSON.stringify({ error: 'Unauthorized' }), {
        status: 401,
        headers: { 'content-type': 'application/json' },
      }),
    )

    await expect(
      searchVault({ query: 'anything' }, mockConfig, mockFetch),
    ).rejects.toThrow('The vault rejected the helper token')
  })

  it('loads VAULT_URL and VAULT_HELPER_TOKEN from env overrides cleanly', () => {
    const cfg = loadVaultConfig({
      VAULT_URL: 'http://localhost:3000/',
      VAULT_HELPER_TOKEN: 'my-token',
    })
    expect(cfg.vaultUrl).toBe('http://localhost:3000')
    expect(cfg.helperToken).toBe('my-token')
  })
})

describe('review fixes', () => {
  it('parses an env file with a BOM, CRLF, quotes, export and = in values', async () => {
    const fs = await import('node:fs')
    const os = await import('node:os')
    const path = await import('node:path')
    const { parseEnvFile } = await import('../src/tools')
    const file = path.join(os.tmpdir(), `vault-env-${Date.now()}.env`)
    fs.writeFileSync(file, '﻿VAULT_URL="http://x.test/"\r\nexport VAULT_HELPER_TOKEN=a=b=c\r\n# note\r\n')
    expect(parseEnvFile(file)).toEqual({ VAULT_URL: 'http://x.test/', VAULT_HELPER_TOKEN: 'a=b=c' })
    fs.unlinkSync(file)
  })

  it('refuses to call the vault without a token and never follows redirects', async () => {
    const { searchVault } = await import('../src/tools')
    const fetchFn = vi.fn()
    await expect(searchVault({ query: 'x' }, { vaultUrl: 'http://v', helperToken: '' }, fetchFn as never)).rejects.toThrow(
      'VAULT_HELPER_TOKEN is not set',
    )
    expect(fetchFn).not.toHaveBeenCalled()
    const okFetch = vi.fn(async () => new Response(JSON.stringify({ items: [] }), { status: 200 }))
    await searchVault({ query: 'x' }, { vaultUrl: 'http://v', helperToken: 't' }, okFetch as never)
    expect((okFetch.mock.calls[0] as unknown as [string, RequestInit])[1].redirect).toBe('error')
  })
})
