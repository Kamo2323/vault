// One line per tool the helper can use. Exit 1 only when no research CLI exists.
import { settings } from '../config'
import { pickResearchCli } from '../claude/research'
import { chromePath, ffmpegBin, findBin, ghState, probe, ytDlpState } from '../tools'

const lines: string[] = []
const line = (ok: boolean | null, name: string, detail: string) => lines.push(`${ok === null ? '[ - ]' : ok ? '[ok ]' : '[no ]'} ${name.padEnd(16)} ${detail}`)
const firstLine = (text: string) => text.trim().split(/\r?\n/)[0] ?? ''

const major = Number(process.versions.node.split('.')[0])
line(major >= 24, 'node', `v${process.versions.node}${major >= 24 ? '' : ' (Node 24 or newer is required)'}`)

const claude = await findBin(settings.claude)
if (claude) {
  const version = firstLine((await probe(claude, ['--version'])).stdout)
  const auth = await probe(claude, ['auth', 'status'], 10_000)
  const status = auth.ok ? (/"loggedIn"\s*:\s*false/.test(auth.stdout) ? 'not logged in (run: claude)' : 'logged in') : process.env.ANTHROPIC_API_KEY ? 'uses ANTHROPIC_API_KEY' : 'login unknown (run: claude)'
  line(true, 'claude', `${version} at ${claude}, ${status}`)
} else line(false, 'claude', 'not found (optional when Codex is installed): https://claude.com/claude-code')

const codex = await findBin(settings.codex)
if (codex) {
  const version = firstLine((await probe(codex, ['--version'])).stdout)
  const auth = await probe(codex, ['login', 'status'], 10_000)
  line(true, 'codex', `${version} at ${codex}, ${auth.ok ? firstLine(auth.stdout || auth.stderr).toLowerCase() : 'not logged in (run: codex login)'}`)
} else line(false, 'codex', 'not found (optional when Claude Code is installed): npm install -g @openai/codex')

const gh = await ghState()
line(gh === 'ready', 'gh', gh === 'ready' ? 'installed and logged in' : gh === 'missing' ? 'not installed: Mine skips your GitHub repo list; GitHub links use the public API' : 'not logged in (run: gh auth login): Mine skips your GitHub repo list')

const chrome = await chromePath()
line(Boolean(chrome), 'Google Chrome', chrome ? chrome : 'not found: websites are filed without screenshots')

const ytDlp = await ytDlpState(settings.python)
line(ytDlp.ok, 'python + yt-dlp', ytDlp.ok ? `${settings.python}, yt-dlp ${ytDlp.version}` : `${ytDlp.reason}: videos are filed as links without details or posters`)

const ffmpeg = await ffmpegBin()
line(Boolean(ffmpeg), 'ffmpeg', ffmpeg ? ffmpeg : 'not found: direct video files are filed without a poster')

line(null, 'Mine sync', settings.owner.importMine ? `on; repo folders: ${settings.repoRoots.join(', ') || 'none found (set REPO_ROOTS)'}` : 'off (importMine is false in vault.config.json)')

const picked = await pickResearchCli()
line(Boolean(picked.cli), 'research', picked.cli ? `${picked.cli === 'claude' ? 'Claude Code' : 'Codex'}${settings.researchCli ? ' (RESEARCH_CLI)' : ''}` : picked.error)

console.log(lines.join('\n'))
process.exitCode = picked.cli ? 0 : 1
