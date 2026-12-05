import { readFile, readdir } from 'node:fs/promises'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import path from 'node:path'
import type { MineItemInput } from '../contracts'
import { childEnv } from '../process'

export interface Source { skillMd?: string; readme?: string; packageJson?: string; head?: string; tree?: string[]; commits?: string }
export type ScannedItem = MineItemInput & { source?: Source }
export type Exec = (bin: string, args: string[], cwd?: string) => Promise<string>
const run = promisify(execFile)
export const exec: Exec = async (bin, args, cwd) => (await run(bin, args, { cwd, env: childEnv(), windowsHide: true, timeout: 30_000, maxBuffer: 8 * 1024 * 1024 })).stdout
export async function read(file: string): Promise<string> {
  try { return await readFile(file, 'utf8') } catch (error: any) { if (error.code !== 'ENOENT') console.warn(`Skipping unreadable file: ${file}`); return '' }
}
export async function dirs(dir: string): Promise<string[]> {
  try { return (await readdir(dir, { withFileTypes: true })).filter(d => d.isDirectory() || d.isSymbolicLink()).map(d => d.name).sort() }
  catch (error: any) { if (error.code !== 'ENOENT') console.warn(`Skipping unreadable folder: ${dir}`); return [] }
}
export async function readJson(file: string): Promise<Record<string, any>> {
  const raw = await read(file); if (!raw) return {}
  try { const value = JSON.parse(raw); if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error(); return value }
  catch { console.warn(`Ignoring corrupt JSON file: ${file}`); return {} }
}
export interface Plugin { name: string; key: string; installPath: string; github?: string }
export async function plugins(file: string): Promise<Plugin[]> {
  const data = await readJson(file); const found = new Map<string, Plugin>()
  const known = await readJson(path.join(path.dirname(file), 'known_marketplaces.json'))
  const settings = await readJson(path.join(path.dirname(file), '..', 'settings.json'))
  for (const [key, entries] of Object.entries(data.plugins ?? {})) {
    const name = key.split('@')[0]
    if (settings.enabledPlugins?.[key] === false) continue
    for (const entry of Array.isArray(entries) ? entries : [entries]) {
      if (typeof entry?.installPath !== 'string' || found.has(key)) continue
      let github: string | undefined
      // The catalog records each plugin's public repository, when available.
      const market = key.slice(key.indexOf('@') + 1)
      if (known[market]?.source?.source === 'github' && typeof known[market]?.source?.repo === 'string') github = known[market].source.repo
      const catalogPath = path.join(path.dirname(file), 'marketplaces', market, '.claude-plugin', 'marketplace.json')
      const catalog = await readJson(catalogPath)
      if (Array.isArray(catalog.plugins)) {
        const p = catalog.plugins.find((p: any) => p?.name === name)
        const url = typeof p?.source === 'object' ? p.source.repo ?? p.source.url : undefined
        if (typeof url === 'string') github = url.replace(/^https:\/\/github.com\//, '').replace(/\.git$/, '')
      }
      found.set(key, { key, name, installPath: entry.installPath, github })
    }
  }
  return [...found.values()]
}
