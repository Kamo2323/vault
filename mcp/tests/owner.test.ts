import { afterEach, expect, test, vi } from 'vitest'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import { StdioClientTransport, getDefaultEnvironment } from '@modelcontextprotocol/sdk/client/stdio.js'
import { createVaultMcpServer, toolDescriptions } from '../src/index'
import { designReferences, loadVaultConfig } from '../src/tools'
import { normalizeOwner } from '../../web/src/lib/shared/owner'

afterEach(() => { vi.unstubAllEnvs() })

async function listedDescriptions(owner = normalizeOwner({ ownerName: 'Ana', vaultName: 'Ana’s Shelf' })) {
  const server = createVaultMcpServer(owner); const client = new Client({ name: 'owner-test', version: '1' })
  const [serverTransport, clientTransport] = InMemoryTransport.createLinkedPair()
  await Promise.all([server.connect(serverTransport), client.connect(clientTransport)])
  try { return (await client.listTools()).tools.map(t => ({ name: t.name, description: t.description ?? '', schema: JSON.stringify(t.inputSchema) })) }
  finally { await client.close(); await server.close() }
}

test('every tool description uses the configured vault name and never a personal default', async () => {
  const tools = await listedDescriptions()
  expect(tools).toHaveLength(6)
  for (const tool of tools) {
    expect(tool.description).toContain('Ana’s Shelf')
    expect(tool.description + tool.schema).not.toMatch(/Maximilian|\bhis\b|\bPC\b/)
  }
  expect(tools.find(t => t.name === 'search_vault')!.description).toContain("installed on Ana's computer")
})

test('without an owner name the descriptions fall back to neutral wording', () => {
  const text = toolDescriptions(normalizeOwner({}))
  expect(text.search_vault).toContain('My Vault')
  expect(text.search_vault).toContain("the owner's computer")
  expect(text.add_to_vault).toContain("the helper on the owner's computer")
})

test('the server reads the owner config file named by VAULT_CONFIG', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'vault-mcp-owner-'))
  const file = path.join(dir, 'vault.config.json')
  writeFileSync(file, JSON.stringify({ ownerName: 'Bo', vaultName: 'Bo Base' }))
  vi.stubEnv('VAULT_CONFIG', file)
  const server = createVaultMcpServer(); const client = new Client({ name: 'owner-test', version: '1' })
  const [serverTransport, clientTransport] = InMemoryTransport.createLinkedPair()
  await Promise.all([server.connect(serverTransport), client.connect(clientTransport)])
  try {
    const { tools } = await client.listTools()
    expect(tools.every(t => t.description?.includes('Bo Base'))).toBe(true)
  } finally { await client.close(); await server.close() }
  const intro = await designReferences({}, { vaultUrl: 'https://vault.example', helperToken: 'fixture' }, async () => Response.json({ items: [] }))
  expect(intro).toContain('From Bo Base (0 items)')
})

test('loadVaultConfig reads an env file and trims the trailing slash', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'vault-mcp-env-'))
  const envFile = path.join(dir, '.env')
  writeFileSync(envFile, 'VAULT_URL=https://vault.example/\nVAULT_HELPER_TOKEN=from-file\n')
  expect(loadVaultConfig({}, envFile)).toEqual({ vaultUrl: 'https://vault.example', helperToken: 'from-file' })
})

test('node start.mjs serves over stdio from an unrelated working directory', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'vault-mcp-cwd-'))
  const file = path.join(dir, 'vault.config.json')
  writeFileSync(file, JSON.stringify({ vaultName: 'Elsewhere Vault' }))
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [path.resolve(__dirname, '../start.mjs')],
    cwd: dir,
    env: { ...getDefaultEnvironment(), VAULT_CONFIG: file },
    stderr: 'pipe',
  })
  const client = new Client({ name: 'stdio-test', version: '1' })
  await client.connect(transport)
  try {
    const { tools } = await client.listTools()
    expect(tools.map(t => t.name).sort()).toEqual(['add_to_vault', 'design_references', 'get_vault_item', 'list_vault', 'read_notebook', 'search_vault'])
    expect(tools.every(t => t.description?.includes('Elsewhere Vault'))).toBe(true)
  } finally { await client.close() }
}, 30_000)
