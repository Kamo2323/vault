import path from 'node:path'
import { matchKeysFor, slugName } from '../contracts'
import { dirs, plugins, read, type ScannedItem } from './common'
import { frontmatter } from './frontmatter'

export async function scanSkills(opts: { skillsDir: string; pluginsFile: string }): Promise<ScannedItem[]> {
  const found = new Map<string, ScannedItem>()
  async function skill(folder: string, group: string, plugin?: string, github?: string) {
    try {
    const md = await read(path.join(folder, 'SKILL.md')); if (!md) return
    const fm = frontmatter(md, path.join(folder, 'SKILL.md')); const title = fm.name ?? path.basename(folder); const name = slugName(title)
    const local_key = plugin ? `skill:plugin:${plugin}:${name}` : `skill:own:${name}`
    if (found.has(local_key)) return
    found.set(local_key, { local_key, kind: 'skill', title, tagline: (fm.description ?? '').split(/(?<=[.!?])\s/)[0].slice(0, 120), description: fm.description ?? '', body_md: fm.body, cover_url: null, tags: [], meta: { group, local_path: folder }, match_keys: matchKeysFor({ skill_name: name, github_full_name: github }), source: { skillMd: md } })
    } catch { console.warn(`Skipping invalid skill: ${folder}`) }
  }
  async function synced(folder: string, depth = 0): Promise<void> {
    if (depth > 8) return
    if (await read(path.join(folder, 'SKILL.md'))) { await skill(folder, 'Your skills (synced)'); return }
    for (const name of await dirs(folder)) await synced(path.join(folder, name), depth + 1)
  }
  for (const name of await dirs(opts.skillsDir)) {
    if (name === 'synced') await synced(path.join(opts.skillsDir, name))
    else await skill(path.join(opts.skillsDir, name), 'Your skills')
  }
  for (const p of await plugins(opts.pluginsFile)) for (const name of await dirs(path.join(p.installPath, 'skills'))) await skill(path.join(p.installPath, 'skills', name), p.name, p.key, p.github)
  return [...found.values()]
}
