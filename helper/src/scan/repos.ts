import path from 'node:path'
import { access, readdir, mkdir, writeFile } from 'node:fs/promises'
import { githubFullName, matchKeysFor } from '../contracts'
import { dirs, exec, read, readJson, type Exec, type ScannedItem } from './common'
import { settings } from '../config'
import { ghMessage, ghState, warnOnce, type GhState } from '../tools'

const ignored = new Set(['node_modules', 'dist', '.git', '.next', 'build', 'vendor', 'Windows', 'Program Files', 'Program Files (x86)', '$Recycle.Bin', 'System Volume Information'])
const languages: Record<string, string> = { '.ts': 'TypeScript', '.tsx': 'TypeScript', '.js': 'JavaScript', '.jsx': 'JavaScript', '.py': 'Python', '.rs': 'Rust', '.go': 'Go', '.cs': 'C#', '.java': 'Java', '.css': 'CSS', '.html': 'HTML' }
async function languageCounts(dir: string, depth = 0, counts: Record<string, number> = {}): Promise<Record<string, number>> {
  if (depth > 3) return counts
  let entries: Awaited<ReturnType<typeof readdir>>
  try { entries = await readdir(dir, { withFileTypes: true }) as any } catch { console.warn(`Skipping unreadable folder: ${dir}`); return counts }
  for (const e of entries as any[]) {
    if (ignored.has(e.name) || e.isSymbolicLink()) continue
    if (e.isDirectory()) await languageCounts(path.join(dir, e.name), depth + 1, counts)
    else { const lang = languages[path.extname(e.name)]; if (lang) counts[lang] = (counts[lang] ?? 0) + 1 }
  }
  return counts
}
export function remoteName(remote: string): string | null { return githubFullName(remote.trim().replace(/^git@github.com:/i, 'https://github.com/').replace(/^ssh:\/\/git@github.com\//i, 'https://github.com/')) }
export async function scanRepos(opts: { roots: string[]; exec?: Exec; cacheFile?: string; gh?: () => Promise<GhState> }): Promise<ScannedItem[]> {
  const run = opts.exec ?? exec; const found = new Map<string, ScannedItem>()
  const optionalGit = async (args: string[], cwd: string) => { try { return (await run('git', args, cwd)).trim() } catch { return '' } }
  for (const root of opts.roots) for (const name of await dirs(root)) {
    if (ignored.has(name)) continue
    const folder = path.join(root, name)
    try { await access(path.join(folder, '.git')) } catch { continue }
    try {
    const remote = remoteName(await optionalGit(['remote', 'get-url', 'origin'], folder))
    const readme = await read(path.join(folder, 'README.md')) || await read(path.join(folder, 'readme.md'))
    const packageJson = await read(path.join(folder, 'package.json'))
    let pkg: any = {}; try { pkg = JSON.parse(packageJson || '{}');if(!pkg || typeof pkg!=='object' || Array.isArray(pkg))throw new Error() } catch { console.warn(`Ignoring corrupt package.json in ${folder}`);pkg={} }
    const head = await optionalGit(['rev-parse', 'HEAD'], folder)
    const last_commit_at = await optionalGit(['log', '-1', '--format=%cI'], folder)
    const commits = await optionalGit(['log', '-5', '--format=%s'], folder)
    const counts = await languageCounts(folder)
    const stack = [...new Set([...Object.entries(counts).sort((a,b) => b[1]-a[1]).map(([k]) => k), ...Object.keys(pkg.dependencies ?? {}).slice(0, 12)])].slice(0, 12)
    const local_key = `repo:${remote ?? `local:${name.toLowerCase()}`}`
    found.set(local_key, { local_key, kind: 'repo', title: name, tagline: pkg.description ?? '', description: pkg.description ?? '', body_md: '', cover_url: null, source_url: remote ? `https://github.com/${remote}` : null, meta: { local_path: folder, last_commit_at: last_commit_at || undefined, stack, run_command: pkg.scripts?.dev ? 'npm run dev' : pkg.scripts?.start ? 'npm start' : undefined, ...(remote ? { github: { full_name: remote, url: `https://github.com/${remote}` } } : {}) }, match_keys: matchKeysFor({ github_full_name: remote }), source: { readme, packageJson, head, commits, tree: (await readdir(folder)).filter(x => !ignored.has(x)) } })
    } catch { console.warn(`Skipping invalid repository: ${folder}`) }
  }
  // Without gh (missing or logged out) Mine lists local repositories only; the sync's
  // shrink guard keeps remote-only items from being deleted by a sudden drop.
  const gh = await (opts.gh ?? ghState)()
  if (gh !== 'ready') { warnOnce('gh-sync', `Skipping your GitHub repository list: ${ghMessage(gh)}.`); return [...found.values()] }
  // A failed GitHub inventory must abort sync, rather than deleting remote-only Mine items.
  const github = JSON.parse(await run('gh', ['repo', 'list', '--limit', '200', '--json', 'name,description,isPrivate,primaryLanguage,updatedAt,url']))
  const cacheFile = opts.cacheFile ?? path.join(settings.dataDir,'github-readmes.json')
  const cached = await readJson(cacheFile); const current: Record<string,unknown> = {}
  for (const repo of github) {
    try {
    const fullName = githubFullName(repo.url); if (!fullName) continue
    const key = `repo:${fullName}`; const item = found.get(key)
    const gh = { full_name: fullName, url: repo.url, private: !!repo.isPrivate, language: repo.primaryLanguage?.name }
    if (item) { item.meta.github = gh; if (!item.description) item.description = repo.description ?? ''; continue }
    let readme = repo.description ?? ''
    const cacheKey = `${fullName}:${repo.updatedAt}`
    if (repo.updatedAt && typeof cached[cacheKey] === 'string') readme = cached[cacheKey]
    else try { const data = JSON.parse(await run('gh', ['api', `repos/${fullName}/readme`])); if (data.content) readme = Buffer.from(data.content, 'base64').toString('utf8') } catch { console.warn(`README unavailable for ${fullName}; using repository metadata.`) }
    if (repo.updatedAt) current[cacheKey] = readme
    found.set(key, { local_key: key, kind: 'repo', title: repo.name, tagline: repo.description ?? '', description: repo.description ?? '', body_md: '', cover_url: null, source_url: repo.url, match_keys: matchKeysFor({ source_url: repo.url }), meta: { github: gh, last_commit_at: repo.updatedAt, stack: gh.language ? [gh.language] : [] }, source: { readme, head: repo.updatedAt } })
    } catch { console.warn('Skipping invalid GitHub repository entry.') }
  }
  await mkdir(path.dirname(cacheFile),{recursive:true}); await writeFile(cacheFile,JSON.stringify(current))
  return [...found.values()]
}
