import path from 'node:path'
import { matchKeysFor, slugName } from '../contracts'
import { plugins, readJson, type ScannedItem } from './common'

function npxPackage(config: any): string | undefined {
  if (!/(^|[\\/])npx(?:\.cmd|\.exe)?$/i.test(config.command ?? '')) return
  const args: unknown[] = Array.isArray(config.args) ? config.args : []
  // Read only the package position; arbitrary option values never enter scanner output.
  for (let i = 0; i < args.length; i++) {
    const arg = args[i]; if (typeof arg !== 'string') continue
    if (arg === '-y' || arg === '--yes') continue
    if (arg.startsWith('-')) return
    return /^(?:@[a-z0-9_.-]+\/)?[a-z0-9_.-]+(?:@[^\s]+)?$/i.test(arg) ? arg.replace(/(?<!^)@[^/]*$/, '') : undefined
  }
}
export async function scanMcp(opts: { configFile: string; pluginsFile: string }): Promise<ScannedItem[]> {
  const items: ScannedItem[] = []
  function servers(values: unknown, group: string, key = group) {
    if (!values || typeof values !== 'object' || Array.isArray(values)) return
    for (const [name, value] of Object.entries(values)) {
      try {
      const c: any = value; if (!c || typeof c !== 'object' || !(c.command || c.url || c.type)) continue
      const transport = ['stdio', 'http', 'sse'].includes(c.type) ? c.type : c.url ? 'http' : 'stdio'
      const pkg = npxPackage(c)
      items.push({ local_key: `mcp:${slugName(key)}:${slugName(name)}`, kind: 'mcp', title: name, tagline: `${transport} MCP server${pkg ? ` · ${pkg}` : ''}`, description: `${name} is available in ${group} over ${transport}${pkg ? ` using ${pkg}` : ''}.`, body_md: `## What it is\n\n${name}, an MCP server.\n\n## Connection\n\nTransport: ${transport}${pkg ? `\n\nPackage: ${pkg}` : ''}\n\n## Where it lives\n\n${group}`, cover_url: null, tags: [transport], meta: { group }, match_keys: matchKeysFor({ mcp_name: name, npm_package: pkg }) })
      } catch { console.warn('Skipping invalid MCP server configuration.') }
    }
  }
  const user = await readJson(opts.configFile)
  servers(user.mcpServers, 'Claude Code')
  for (const [folder, project] of Object.entries(user.projects ?? {})) if (project && typeof project === 'object') servers((project as any).mcpServers, 'Claude Code', `Claude Code:${folder}`)
  for (const p of await plugins(opts.pluginsFile)) servers((await readJson(path.join(p.installPath, '.mcp.json'))).mcpServers, p.name, p.key)
  return [...new Map(items.map(i => [i.local_key,i])).values()]
}
