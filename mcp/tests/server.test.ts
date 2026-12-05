import { afterEach, expect, test, vi } from 'vitest'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import { createVaultMcpServer } from '../src/index'

afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals() })
test('MCP publishes new kind enums, label filters and a working read_notebook tool', async () => {
  vi.stubEnv('VAULT_URL','http://localhost:3000'); vi.stubEnv('VAULT_HELPER_TOKEN','fixture')
  const fetcher = vi.fn<typeof fetch>(async () => Response.json({ notebook: { body_md: '# Notes', updated_at: 'today', version: 3 } }))
  vi.stubGlobal('fetch',fetcher)
  const server = createVaultMcpServer(); const client = new Client({ name: 'h-test', version: '1' })
  const [serverTransport,clientTransport] = InMemoryTransport.createLinkedPair()
  try {
    await Promise.all([server.connect(serverTransport),client.connect(clientTransport)])
    const { tools } = await client.listTools()
    for (const name of ['search_vault','list_vault']) {
      const schema = tools.find(t => t.name === name)!.inputSchema as any
      expect(schema.properties.kind.enum).toContain('video'); expect(schema.properties.kind.enum).toContain('post')
      expect(schema.properties.label.type).toBe('string')
    }
    expect(tools.map(t => t.name)).toContain('read_notebook')
    const result = await client.callTool({ name: 'read_notebook', arguments: {} })
    expect(result.isError).not.toBe(true)
    expect(JSON.parse((result.content as any)[0].text)).toEqual({ body_md: '# Notes', updated_at: 'today' })
    expect(String(fetcher.mock.calls[0][0])).toBe('http://localhost:3000/api/helper/notebook')
  } finally { await client.close(); await server.close() }
})
