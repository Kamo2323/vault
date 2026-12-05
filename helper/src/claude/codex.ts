// Research runner for the OpenAI Codex CLI (`codex exec`), used when Claude Code is not
// installed or RESEARCH_CLI=codex. Same options and result shape as runClaude.
import { spawn } from 'node:child_process'
import { appendFile, mkdir, readdir, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { settings } from '../config'
import { childEnv, groupOptions, killTree } from '../process'
import { findBin } from '../tools'
import { emptyUsage, type ClaudeResult } from './stream'
import type { ClaudeOptions } from './run'

const IMAGE = /\.(png|jpe?g|webp|gif)$/i
/**
 * Codex features that would let a research run reach beyond the prompt: shell and code
 * execution, sub-agents, plugins, apps, browsers, hooks and memories. With all of them off
 * the model has only web search (when asked for) and the images attached to the prompt.
 */
export const CODEX_DISABLED_FEATURES = ['shell_tool', 'unified_exec', 'code_mode_host', 'multi_agent', 'goals', 'plugins', 'apps', 'hooks', 'browser_use', 'computer_use', 'in_app_browser', 'image_generation', 'memories']

/**
 * OpenAI structured output needs a strict schema: every object closed and every property
 * required. Optional properties become nullable; parseCodexJson drops the nulls again.
 */
export function strictSchema(schema: unknown): unknown {
  if (Array.isArray(schema)) return schema.map(strictSchema)
  if (!schema || typeof schema !== 'object') return schema
  const { $schema: _draft, default: _default, ...rest } = schema as Record<string, unknown>
  const out: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(rest)) out[key] = key === 'properties' ? value : strictSchema(value)
  if (rest.type === 'object' && rest.properties && typeof rest.properties === 'object') {
    const required = new Set(Array.isArray(rest.required) ? rest.required as string[] : [])
    const properties: Record<string, unknown> = {}
    for (const [key, value] of Object.entries(rest.properties as Record<string, unknown>)) {
      const strict = strictSchema(value)
      properties[key] = required.has(key) ? strict : { anyOf: [strict, { type: 'null' }] }
    }
    out.properties = properties; out.required = Object.keys(properties); out.additionalProperties = false
  }
  return out
}
/** Removes the nulls strictSchema added for properties the original schema left optional. */
export function dropOptionalNulls(value: unknown, schema: unknown): unknown {
  if (!schema || typeof schema !== 'object' || value === null || typeof value !== 'object') return value
  const s = schema as Record<string, any>
  if (Array.isArray(value)) return s.items ? value.map(v => dropOptionalNulls(v, s.items)) : value
  if (!s.properties) return value
  const required = new Set<string>(Array.isArray(s.required) ? s.required : [])
  const out: Record<string, unknown> = {}
  for (const [key, v] of Object.entries(value as Record<string, unknown>)) {
    if (v === null && !required.has(key)) continue
    out[key] = dropOptionalNulls(v, s.properties[key])
  }
  return out
}

export function buildCodexArgv(opts: ClaudeOptions, files: { schemaFile?: string; images?: string[] } = {}, model = settings.codexModel): string[] {
  const web = opts.tools.includes('WebSearch') || opts.tools.includes('WebFetch')
  const args = ['exec', '--json', '--ephemeral', '--skip-git-repo-check', '--ignore-user-config', '--ignore-rules',
    '--sandbox', 'read-only', '-c', 'approval_policy="never"', '-c', `web_search="${web ? 'live' : 'disabled'}"`, '-c', 'project_doc_max_bytes=0',
    ...CODEX_DISABLED_FEATURES.flatMap(feature => ['--disable', feature]), '-C', opts.cwd]
  if (model) args.push('-m', model)
  if (files.schemaFile) args.push('--output-schema', files.schemaFile)
  for (const image of files.images ?? []) args.push('-i', image)
  // The prompt always travels over stdin: no command-line length limit and no quoting.
  args.push('-')
  return args
}

export class CodexParser {
  private buffer = ''; private last: string | null = null; private usage = emptyUsage(); private done = false; private error?: string
  constructor(private onStep?: (label: string) => void) {}
  push(chunk: string) {
    this.buffer += chunk
    let newline: number
    while ((newline = this.buffer.indexOf('\n')) >= 0) { const line = this.buffer.slice(0, newline); this.buffer = this.buffer.slice(newline + 1); this.line(line) }
  }
  private line(line: string) {
    if (!line.trim()) return
    let event: any; try { event = JSON.parse(line) } catch { return /* codex prints occasional non-JSON notices */ }
    const item = event.item
    if (item?.type === 'web_search') {
      const url = item.action?.url; const query = item.query || item.action?.query
      if (event.type === 'item.completed' && url) { let host = 'the page'; try { host = new URL(url).hostname } catch {} this.onStep?.(`Reading ${host}`) }
      else if (event.type === 'item.completed' && query && !/^https?:\/\//.test(query)) this.onStep?.(`Searching “${String(query).slice(0, 160)}”`)
    }
    if (event.type === 'item.completed' && item?.type === 'agent_message' && typeof item.text === 'string') this.last = item.text
    if (event.type === 'turn.completed') {
      this.done = true
      const u = event.usage ?? {}
      this.usage = { input_tokens: Math.max(0, Number(u.input_tokens ?? 0) - Number(u.cached_input_tokens ?? 0)), cache_creation_input_tokens: Number(u.cache_write_input_tokens ?? 0), cache_read_input_tokens: Number(u.cached_input_tokens ?? 0), output_tokens: Number(u.output_tokens ?? 0) }
    }
    if (event.type === 'turn.failed' || event.type === 'error') this.error = String(event.error?.message ?? event.message ?? 'unknown error').slice(0, 300)
  }
  finish(schema?: object): ClaudeResult {
    if (this.buffer.trim()) this.line(this.buffer); this.buffer = ''
    if (this.error && !this.done) throw new Error(`Codex could not complete this request: ${this.error}`)
    if (!this.done || this.last === null) throw new Error('Codex ended without a result')
    let json: unknown = null
    try { json = JSON.parse(this.last.trim().replace(/^```(?:json)?\s*|\s*```$/g, '')) } catch {}
    if (schema && json !== null) json = dropOptionalNulls(json, schema)
    return { json, text: this.last, usage: this.usage, costUsd: null }
  }
}

export async function resolveCodex(bin: string): Promise<string> {
  const found = await findBin(bin)
  if (found) return found
  throw new Error('Codex was not found. Install it (npm install -g @openai/codex) or set CODEX_BIN to its full path.')
}

export async function runCodex(opts: ClaudeOptions, deps: { bin?: string; leadingArgs?: string[]; dataDir?: string } = {}): Promise<ClaudeResult> {
  const dataDir = deps.dataDir ?? settings.dataDir
  await mkdir(opts.cwd, { recursive: true }); await mkdir(dataDir, { recursive: true })
  const bin = deps.bin ?? await resolveCodex(settings.codex)
  if (opts.signal?.aborted) throw new Error('Job timed out. Please try again.')
  const { $schema: _draft, ...schema } = (opts.jsonSchema ?? {}) as Record<string, unknown>
  let schemaFile: string | undefined
  if (opts.jsonSchema) { schemaFile = path.join(opts.cwd, `.codex-schema-${process.pid}-${Date.now()}.json`); await writeFile(schemaFile, JSON.stringify(strictSchema(schema))) }
  // Codex has no scoped Read tool: the job's own image files go with the prompt instead.
  const images = opts.tools.includes('Read') ? await jobImages(opts.cwd) : []
  const args = buildCodexArgv(opts, { schemaFile, images })
  const parser = new CodexParser(opts.onStep)
  // A .js entry (npm's Codex on Windows) runs under this node, never through a shell.
  const [cmd, lead] = bin.endsWith('.js') ? [process.execPath, [bin]] : [bin, []]
  const child = spawn(cmd, [...lead, ...(deps.leadingArgs ?? []), ...args], { cwd: opts.cwd, env: childEnv(), shell: false, windowsHide: true, ...groupOptions(), stdio: ['pipe', 'pipe', 'pipe'] })
  child.stdin.on('error', () => {})
  child.stdin.end(images.length ? `${opts.prompt}\nThe job's image files are attached to this message.` : opts.prompt)
  let stream = ''; let failure: Error | undefined; let timer: ReturnType<typeof setTimeout> | undefined
  let rejectRun: ((error: Error) => void) | undefined
  const abort = () => { failure = new Error('Job timed out. Please try again.'); killTree(child); rejectRun?.(failure) }
  opts.signal?.addEventListener('abort', abort, { once: true })
  let result: ClaudeResult | undefined
  try {
    result = await new Promise<ClaudeResult>((resolve, reject) => {
      rejectRun = reject
      if (opts.signal?.aborted) { abort(); return }
      timer = setTimeout(() => { failure = new Error('Codex timed out. Please try again.'); killTree(child); reject(failure) }, opts.timeoutMs ?? 180_000)
      child.stdout.setEncoding('utf8')
      child.stdout.on('data', (chunk: string) => { stream += chunk; parser.push(chunk) })
      // stderr stays on the helper's console only, never sent to the vault.
      let stderrTail = ''
      child.stderr.setEncoding('utf8')
      child.stderr.on('data', (chunk: string) => { stderrTail = (stderrTail + chunk).slice(-400) })
      child.on('error', () => reject(new Error('Could not start Codex. Check CODEX_BIN.')))
      child.on('close', code => {
        if (failure) return reject(failure)
        if (code !== 0) {
          const firstLine = stderrTail.trim().split(/\r?\n/).filter(l => !/^Reading (additional )?(input|prompt) from stdin/.test(l))[0]?.slice(0, 200)
          if (firstLine) console.warn(`codex exited ${code}: ${firstLine}`)
          return reject(new Error(`Codex exited with code ${code}. Check that Codex is logged in (run: codex login) or try again.`))
        }
        try { resolve(parser.finish(opts.jsonSchema ? schema : undefined)) } catch (e) { reject(e) }
      })
    })
    if (opts.recordStreamPath) { await mkdir(path.dirname(opts.recordStreamPath), { recursive: true }); await writeFile(opts.recordStreamPath, stream) }
    return result
  } finally {
    clearTimeout(timer)
    opts.signal?.removeEventListener('abort', abort)
    if (schemaFile) await rm(schemaFile, { force: true }).catch(() => {})
    await appendFile(path.join(dataDir, 'usage.jsonl'), JSON.stringify({ at: new Date().toISOString(), jobId: opts.jobId ?? null, cli: 'codex', model: settings.codexModel || 'codex-default', ...(result?.usage ?? emptyUsage()), costUsd: null }) + '\n')
  }
}

/** Image files anywhere in the job folder (screenshots, photos, posters), at most 8. */
async function jobImages(dir: string): Promise<string[]> {
  try {
    const entries = await readdir(dir, { recursive: true, withFileTypes: true })
    return entries.filter(e => e.isFile() && IMAGE.test(e.name)).map(e => path.join(e.parentPath, e.name)).sort().slice(0, 8)
  } catch { return [] }
}
