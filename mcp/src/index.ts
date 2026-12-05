import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import { z } from 'zod'
import { pathToFileURL } from 'node:url'
import { KINDS } from '../../web/src/lib/types'
import { loadOwnerConfig } from '../../web/src/lib/shared/owner-file'
import { ownerPossessive, type OwnerConfig } from '../../web/src/lib/shared/owner'
import {
  addToVault,
  designReferences,
  getVaultItem,
  listVault,
  loadVaultConfig,
  searchVault,
  readNotebook,
} from './tools'

const kindEnum = z.enum(KINDS as unknown as [typeof KINDS[number], ...typeof KINDS[number][]])
const worldEnum = z.enum(['mine', 'saved'])

/** The six tool descriptions, worded from the owner config (vault.config.json). */
export function toolDescriptions(owner: OwnerConfig) {
  const vault = owner.vaultName
  const whose = ownerPossessive(owner)
  return {
    search_vault: `Search ${vault} across Mine (installed on ${whose} computer) and Saved (skills, repos, MCP servers, websites, images, videos, reels, X posts).`,
    list_vault: `List items in ${vault} for a given world ('mine' or 'saved') and kind.`,
    get_vault_item: `Fetch the full markdown one-pager and metadata for a single item in ${vault}.`,
    design_references: `Retrieve saved websites (those labelled Web design first), images (complete groups), and videos from ${vault} with palettes, fonts, layout notes, and image URLs.`,
    read_notebook: `Read ${whose} saved notebook from ${vault} as Markdown with its last update date.`,
    add_to_vault: `Queue a URL (and optional note) to be researched and filed into ${vault} by the helper on ${whose} computer.`,
  }
}

export function createVaultMcpServer(owner: OwnerConfig = loadOwnerConfig()) {
  const text = toolDescriptions(owner)
  const server = new McpServer({
    name: 'vault',
    version: '0.1.0',
  })

  server.registerTool(
    'search_vault',
    {
      description: text.search_vault,
      inputSchema: {
        query: z.string().min(1).describe('Search query over title, tagline, description, notes, and tags'),
        world: worldEnum.optional().describe("Filter by 'mine' (installed) or 'saved' (bookmarked)"),
        kind: kindEnum.optional().describe('Filter by item kind'),
        label: z.string().optional().describe('Filter by one personal label, case-insensitively'),
      },
    },
    async (args) => {
      try {
        const result = await searchVault(args, loadVaultConfig())
        return { content: [{ type: 'text', text: result }] }
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err)
        return { content: [{ type: 'text', text: message }], isError: true }
      }
    },
  )

  server.registerTool(
    'list_vault',
    {
      description: text.list_vault,
      inputSchema: {
        world: worldEnum.describe("'mine' (installed on this computer) or 'saved' (bookmarked)"),
        kind: kindEnum.describe("Item kind: skill, repo, mcp, website, image, video, reel, or post"),
        label: z.string().optional().describe('Filter by one personal label, case-insensitively'),
      },
    },
    async (args) => {
      try {
        const result = await listVault(args, loadVaultConfig())
        return { content: [{ type: 'text', text: result }] }
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err)
        return { content: [{ type: 'text', text: message }], isError: true }
      }
    },
  )

  server.registerTool(
    'get_vault_item',
    {
      description: text.get_vault_item,
      inputSchema: {
        id: z.string().min(1).describe('Vault item ID'),
      },
    },
    async (args) => {
      try {
        const result = await getVaultItem(args, loadVaultConfig())
        return { content: [{ type: 'text', text: result }] }
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err)
        return { content: [{ type: 'text', text: message }], isError: true }
      }
    },
  )

  server.registerTool(
    'design_references',
    {
      description: text.design_references,
      inputSchema: {
        query: z.string().optional().describe('Optional filter query over saved websites and images'),
      },
    },
    async (args) => {
      try {
        const result = await designReferences(args, loadVaultConfig(), fetch, owner)
        return { content: [{ type: 'text', text: result }] }
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err)
        return { content: [{ type: 'text', text: message }], isError: true }
      }
    },
  )

  server.registerTool(
    'read_notebook',
    {
      description: text.read_notebook,
      inputSchema: {},
    },
    async () => {
      try {
        const notebook = await readNotebook({}, loadVaultConfig())
        return { content: [{ type: 'text', text: JSON.stringify(notebook) }] }
      } catch (err) {
        return { content: [{ type: 'text', text: err instanceof Error ? err.message : String(err) }], isError: true }
      }
    },
  )

  server.registerTool(
    'add_to_vault',
    {
      description: text.add_to_vault,
      inputSchema: {
        url: z.string().url().describe('The URL to save to the vault'),
        note: z.string().optional().describe("Optional note explaining why it's being saved"),
      },
    },
    async (args) => {
      try {
        const result = await addToVault(args, loadVaultConfig())
        return { content: [{ type: 'text', text: result }] }
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err)
        return { content: [{ type: 'text', text: message }], isError: true }
      }
    },
  )

  return server
}

/** Starts the server on stdio. start.mjs calls this; so does `tsx src/index.ts`. */
export async function main() {
  const server = createVaultMcpServer()
  const transport = new StdioServerTransport()
  await server.connect(transport)
}

// Importing the server factory for protocol tests must not start stdio.
export function runMain() {
  main().catch((err) => {
    console.error('Vault MCP server error:', err instanceof Error ? err.message : err)
    process.exit(1)
  })
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) runMain()
