import { config } from 'dotenv'
import { realpathSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { loadOwnerConfig, REPO_ROOT } from '../../web/src/lib/shared/owner-file'
export const helperRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
export const repoRoot = REPO_ROOT
config({ path: path.join(helperRoot, '.env'), quiet: true })

/** Folders whose direct children are scanned as git repositories. REPO_ROOTS overrides (path.delimiter-separated). */
export function defaultRepoRoots(platform: NodeJS.Platform = process.platform, home = os.homedir(), resolve: (p: string) => string | null = p => { try { return realpathSync.native(p) } catch { return null } }, env: NodeJS.ProcessEnv = process.env): string[] {
  const fromEnv = env.REPO_ROOTS?.split(path.delimiter).map(x => x.trim()).filter(Boolean)
  if (fromEnv?.length) return fromEnv
  const join = platform === 'win32' ? path.win32.join : path.posix.join
  const candidates = platform === 'win32'
    ? ['C:\\', join(env.USERPROFILE || home, 'source', 'repos'), join(env.USERPROFILE || home, 'Code')]
    : ['Code', 'code', 'Projects', 'projects', 'Developer', 'dev', 'src', 'GitHub', join('Documents', 'GitHub')].map(x => join(home, x))
  // ~/Code and ~/code are one folder on a case-insensitive disk: keep the first spelling.
  const found = new Map<string, string>()
  for (const dir of candidates) { const real = resolve(dir); if (real && !found.has(real)) found.set(real, dir) }
  return [...found.values()]
}
const home = os.homedir()
export const settings = {
  url: process.env.VAULT_URL ?? 'http://localhost:3000', token: process.env.VAULT_HELPER_TOKEN ?? '',
  claude: process.env.CLAUDE_BIN || 'claude', codex: process.env.CODEX_BIN || 'codex',
  /** claude | codex; empty: claude when it resolves, else codex. */
  researchCli: (process.env.RESEARCH_CLI ?? '').trim().toLowerCase(),
  model: process.env.RESEARCH_MODEL || 'sonnet', codexModel: process.env.CODEX_MODEL ?? '',
  python: process.env.PYTHON_BIN || (process.platform === 'win32' ? 'python' : 'python3'),
  skillsDir: path.join(home, '.claude', 'skills'), pluginsFile: path.join(home, '.claude', 'plugins', 'installed_plugins.json'),
  mcpConfig: path.join(home, '.claude.json'), repoRoots: defaultRepoRoots(),
  dataDir: path.join(helperRoot, '.data'), workDir: path.join(helperRoot, '.work'),
  owner: loadOwnerConfig(),
}
