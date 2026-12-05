import { spawn } from 'node:child_process'
import { appendFile, mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import os from 'node:os'
import { settings, helperRoot, repoRoot } from '../config'
import { childEnv, groupOptions, killTree } from '../process'
import { findBin } from '../tools'
import { StreamParser, emptyUsage, type ClaudeResult } from './stream'

export interface ClaudeOptions {
  prompt: string; cwd: string; addDirs?: string[]; tools: ('WebFetch'|'WebSearch'|'Read')[];
  jsonSchema?: object; onStep?: (label: string) => void; timeoutMs?: number; jobId?: string; recordStreamPath?: string; signal?: AbortSignal
}
/** Claude permission-rule form of an absolute path: //C:/x on Windows, //Users/x on macOS. */
export function pathRule(file: string, platform: NodeJS.Platform = process.platform): string {
  const p = platform === 'win32' ? path.win32 : path.posix
  return `//${p.resolve(file).replaceAll('\\', '/').replace(/^\/+/, '')}`
}
/**
 * Read denials. --permission-mode dontAsk already refuses every Read outside the allowed
 * job folder; these name the secrets explicitly in case a rule ever widens. A home-wide
 * deny would also block the job folder (it lives under the home folder, and deny beats allow).
 */
export function deniedReads(platform: NodeJS.Platform = process.platform, home = os.homedir(), helper = helperRoot, repo = repoRoot): string[] {
  const p = platform === 'win32' ? path.win32 : path.posix
  const files = [
    p.join(helper, '.env'), p.join(helper, '.data', '**'), p.join(helper, 'src', '**'),
    ...['.ssh', '.aws', '.claude', '.codex', '.config', '.gnupg'].map(dir => p.join(home, dir, '**')), p.join(home, '.claude.json'),
    p.join(repo, 'web', '.env*'), p.join(repo, '.data', '**'), p.join(repo, 'web', '.data', '**'),
  ]
  return files.map(file => `Read(${pathRule(file, platform)})`)
}
export function buildArgv(opts: ClaudeOptions, model = settings.model, platform: NodeJS.Platform = process.platform): string[] {
  const allowed = opts.tools.map(t => t === 'Read' ? `Read(${pathRule(opts.cwd, platform)}/**)` : t)
  const denied = ['Bash','Write','Edit','NotebookEdit','Task', ...deniedReads(platform)]
  const args = ['-p', opts.prompt, '--output-format', 'stream-json', '--verbose', '--model', model, '--permission-mode', 'dontAsk', '--allowedTools', allowed.join(','), '--disallowedTools', denied.join(','), '--setting-sources', 'project', '--settings', '{"disableAllHooks":true}', '--strict-mcp-config', '--mcp-config', '{"mcpServers":{}}', '--no-session-persistence']
  // zod's toJSONSchema adds "$schema": draft 2020-12, which the Claude CLI's validator
  // cannot resolve ("no schema with key or ref"), so it exits 1 before running. Strip it.
  if (opts.jsonSchema) {
    const { $schema: _draft, ...schema } = opts.jsonSchema as Record<string, unknown>
    args.push('--json-schema', JSON.stringify(schema))
  }
  // cwd is the sole Read scope; callers cannot broaden it via addDirs.
  // --allowedTools controls permission, not availability. Modern Claude adds
  // orchestration and skill tools unless --tools also restricts the tool set.
  args.push('--tools', opts.tools.join(','))
  return args
}
export async function resolveClaude(bin: string): Promise<string> {
  const found = await findBin(bin)
  if (found) return found
  throw new Error(process.platform === 'win32'
    ? 'Claude Code was not found. Install it (https://claude.com/claude-code) or set CLAUDE_BIN to the native claude.exe path.'
    : 'Claude Code was not found. Install it (https://claude.com/claude-code) or set CLAUDE_BIN to its full path.')
}
export async function runClaude(opts: ClaudeOptions, deps: { bin?: string; leadingArgs?: string[]; dataDir?: string } = {}): Promise<ClaudeResult> {
  const dataDir = deps.dataDir ?? settings.dataDir
  await mkdir(opts.cwd, { recursive: true }); await mkdir(dataDir, { recursive: true })
  const parser = new StreamParser(opts.onStep)
  const bin = deps.bin ?? await resolveClaude(settings.claude)
  if(opts.signal?.aborted) throw new Error('Job timed out. Please try again.')
  // Never expose the vault's machine key. ANTHROPIC_API_KEY stays: users without a subscription log in with a key.
  const env = childEnv()
  // CreateProcess has a 32,767-character command-line ceiling, including quoting.
  // Large evidence prompts use Claude's text stdin mode while preserving all security flags.
  const useStdin = opts.prompt.length > 8000
  const args = buildArgv(useStdin ? { ...opts, prompt: '' } : opts)
  if (useStdin) { args.splice(1, 1); args.push('--input-format', 'text') }
  const child = spawn(bin, [...(deps.leadingArgs ?? []), ...args], { cwd: opts.cwd, env, shell: false, windowsHide: true, ...groupOptions(), stdio: ['pipe', 'pipe', 'pipe'] })
  child.stdin.on('error', () => {})
  child.stdin.end(useStdin ? opts.prompt : undefined)
  let stream = ''; let failure: Error | undefined; let timer: ReturnType<typeof setTimeout> | undefined
  const kill = () => killTree(child)
  let rejectRun: ((error: Error)=>void) | undefined
  const abort = () => { failure = new Error('Job timed out. Please try again.'); kill();rejectRun?.(failure) }
  opts.signal?.addEventListener('abort', abort, { once: true }); if (opts.signal?.aborted) abort()
  let result: ClaudeResult | undefined
  try {
    result = await new Promise<ClaudeResult>((resolve, reject) => {
      rejectRun=reject
      if(opts.signal?.aborted) {abort();return}
      timer = setTimeout(() => { failure = new Error('Claude timed out. Please try again.'); kill(); reject(failure) }, opts.timeoutMs ?? 180_000)
      child.stdout.setEncoding('utf8')
      child.stdout.on('data', (chunk: string) => { stream += chunk; try { parser.push(chunk) } catch (e) { failure = e as Error; kill() } })
      // Keep only a short tail of stderr, and only for the helper's own console (never sent to
      // the vault): CLI diagnostics can contain private source material.
      let stderrTail = ''
      child.stderr.setEncoding('utf8')
      child.stderr.on('data', (chunk: string) => { stderrTail = (stderrTail + chunk).slice(-400) })
      child.on('close', code => {
        const firstLine = stderrTail.trim().split(/\r?\n/)[0]?.slice(0, 200)
        if (code !== 0 && firstLine) console.warn(`claude exited ${code}: ${firstLine}`)
      })
      child.on('error', () => reject(new Error('Could not start Claude. Check CLAUDE_BIN.')))
      child.on('close', code => {
        if (failure) return reject(failure)
        if (code !== 0) return reject(new Error(`Claude exited with code ${code}. Check that Claude Code is logged in (run: claude) or try again.`))
        try { resolve(parser.finish()) } catch (e) { reject(e) }
      })
    })
    if (opts.recordStreamPath) { await mkdir(path.dirname(opts.recordStreamPath), { recursive: true }); await writeFile(opts.recordStreamPath, stream) }
    return result
  } finally {
    clearTimeout(timer)
    opts.signal?.removeEventListener('abort', abort)
    await appendFile(path.join(dataDir, 'usage.jsonl'), JSON.stringify({ at: new Date().toISOString(), jobId: opts.jobId ?? null, model: settings.model, ...(result?.usage ?? emptyUsage()), costUsd: result?.costUsd ?? null }) + '\n')
  }
}
