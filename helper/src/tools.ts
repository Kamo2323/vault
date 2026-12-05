// Optional external programs. Each check is cached for the process lifetime and a
// missing tool logs one line, once, instead of failing a job or the sync.
import { execFile } from 'node:child_process'
import { access } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { childEnv } from './process'

const warned = new Set<string>()
export function warnOnce(key: string, message: string): void {
  if (warned.has(key)) return
  warned.add(key); console.warn(message)
}
export function probe(bin: string, args: string[], timeout = 15_000): Promise<{ ok: boolean; stdout: string; stderr: string; missing: boolean }> {
  return new Promise(resolve => {
    execFile(bin, args, { env: childEnv(), windowsHide: true, timeout, maxBuffer: 1024 * 1024 }, (error, stdout, stderr) => {
      resolve({ ok: !error, stdout: String(stdout ?? ''), stderr: String(stderr ?? ''), missing: (error as NodeJS.ErrnoException | null)?.code === 'ENOENT' })
    })
  })
}
const cache = new Map<string, Promise<unknown>>()
function once<T>(key: string, fn: () => Promise<T>): Promise<T> {
  if (!cache.has(key)) cache.set(key, fn())
  return cache.get(key) as Promise<T>
}
/** Test hook: forget cached probes. */
export function resetToolCache(): void { cache.clear(); warned.clear() }

export type GhState = 'ready' | 'missing' | 'logged-out'
export function ghState(): Promise<GhState> {
  return once('gh', async () => {
    const version = await probe('gh', ['--version'])
    if (!version.ok) return 'missing'
    return (await probe('gh', ['auth', 'status'])).ok ? 'ready' : 'logged-out'
  })
}
export function ghMessage(state: GhState): string {
  return state === 'missing' ? 'GitHub CLI (gh) is not installed' : 'GitHub CLI (gh) is not logged in (run: gh auth login)'
}

export function chromeCandidates(platform: NodeJS.Platform = process.platform, home = os.homedir(), env: NodeJS.ProcessEnv = process.env): string[] {
  if (platform === 'darwin') return ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', path.join(home, 'Applications', 'Google Chrome.app', 'Contents', 'MacOS', 'Google Chrome')]
  if (platform === 'win32') return [env.PROGRAMFILES, env['PROGRAMFILES(X86)'], env.LOCALAPPDATA].filter(Boolean).map(base => path.win32.join(base!, 'Google', 'Chrome', 'Application', 'chrome.exe'))
  return ['/opt/google/chrome/chrome', '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable']
}
/** Playwright's channel 'chrome' needs an installed Google Chrome. */
export function chromePath(): Promise<string | null> {
  return once('chrome', async () => {
    for (const file of chromeCandidates()) { try { await access(file); return file } catch {} }
    return null
  })
}

export function ytDlpState(python: string): Promise<{ ok: boolean; version?: string; reason?: string }> {
  return once(`yt-dlp:${python}`, async () => {
    const result = await probe(python, ['-I', '-c', 'import yt_dlp, sys; sys.stdout.write(yt_dlp.version.__version__)'])
    if (result.missing) return { ok: false, reason: `${python} is not installed` }
    if (!result.ok) return { ok: false, reason: `yt-dlp is not installed for ${python} (run: ${python} -m pip install yt-dlp)` }
    return { ok: true, version: result.stdout.trim() }
  })
}

/** ffmpeg from FFMPEG_BIN or PATH; on Windows also WinGet's package folder. */
export async function ffmpegBin(): Promise<string | null> {
  return once('ffmpeg', async () => {
    const explicit = process.env.FFMPEG_BIN
    if (explicit) return explicit
    if ((await probe('ffmpeg', ['-version'])).ok) return 'ffmpeg'
    if (process.platform !== 'win32') return null
    const installed = path.join(os.homedir(), 'AppData', 'Local', 'Microsoft', 'WinGet', 'Links', 'ffmpeg.exe')
    try { await access(installed); return installed } catch {}
    // WinGet's package bin: PATH may contain only imageio's ffmpeg.bat shim, which cannot be spawned without a shell.
    const { readdir } = await import('node:fs/promises')
    const packages = path.join(os.homedir(), 'AppData', 'Local', 'Microsoft', 'WinGet', 'Packages')
    try {
      for (const name of (await readdir(packages)).filter(x => /^Gyan\.FFmpeg/i.test(x))) {
        for (const version of await readdir(path.join(packages, name))) {
          const candidate = path.join(packages, name, version, 'bin', 'ffmpeg.exe')
          try { await access(candidate); return candidate } catch {}
        }
      }
    } catch {}
    return null
  })
}

/** Directories where CLI installers put binaries, in addition to PATH. */
export function binDirs(platform: NodeJS.Platform = process.platform, home = os.homedir(), env: NodeJS.ProcessEnv = process.env): string[] {
  const fromPath = (env.PATH ?? '').split(path.delimiter).filter(Boolean)
  const extra = platform === 'win32'
    ? [path.join(home, '.local', 'bin'), env.APPDATA ? path.join(env.APPDATA, 'npm') : '']
    : [path.join(home, '.local', 'bin'), path.join(home, '.claude', 'local'), path.join(home, '.bun', 'bin'), path.join(home, '.npm-global', 'bin'),
       env.NPM_CONFIG_PREFIX ? path.join(env.NPM_CONFIG_PREFIX, 'bin') : '', '/opt/homebrew/bin', '/usr/local/bin']
  return [...new Set([...fromPath, ...extra].filter(Boolean))]
}
/**
 * Finds an executable without a command shell. Windows only accepts .exe: npm's .cmd
 * shims need cmd.exe, which would re-parse untrusted prompt text.
 */
export async function findBin(bin: string, platform: NodeJS.Platform = process.platform): Promise<string | null> {
  const { constants } = await import('node:fs')
  const usable = async (file: string) => { try { await access(file, platform === 'win32' ? constants.F_OK : constants.X_OK); return true } catch { return false } }
  if (path.isAbsolute(bin) || bin.includes('/') || bin.includes('\\')) return await usable(bin) ? path.resolve(bin) : null
  const name = platform === 'win32' && !bin.toLowerCase().endsWith('.exe') ? `${bin}.exe` : bin
  for (const dir of binDirs(platform)) { const file = path.join(dir, name); if (await usable(file)) return file }
  // npm installs Codex on Windows as a .cmd shim; run its JavaScript entry with node instead.
  if (platform === 'win32' && /^codex(\.exe)?$/i.test(bin)) {
    for (const dir of binDirs(platform)) {
      const file = path.join(dir, 'node_modules', '@openai', 'codex', 'bin', 'codex.js')
      if (await usable(file)) return file
    }
  }
  return null
}
