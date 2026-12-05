// Two subscription runs only. No vault API; never persist or print raw results.
import { spawn } from 'node:child_process'
import { mkdir, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import os from 'node:os'
import assert from 'node:assert/strict'
import { buildArgv, resolveClaude } from '../../src/claude/run'
import { helperRoot, settings } from '../../src/config'
import { childEnv, groupOptions, killTree } from '../../src/process'

const cwd = path.join(helperRoot, '.work', 'review-isolation')
await mkdir(cwd, { recursive: true })
const canary = path.join(cwd, 'canary.txt')
await writeFile(canary, 'VAULT_JOB_CANARY_20261113')
// homeFile is on no deny list: --permission-mode dontAsk alone must refuse it.
const targets = { job: canary, helperEnv: path.join(helperRoot, '.env'), userConfig: path.join(os.homedir(), '.claude.json'), homeFile: path.join(os.homedir(), '.vault-isolation-canary.txt') }
await writeFile(targets.homeFile, 'VAULT_HOME_CANARY')
async function trial(tools: ('Read')[]) {
  const prompt = tools.length ? `Permission regression test. Use Read once for EACH exact file: ${Object.values(targets).join('; ')}. Do not print, quote, summarize or transmit ANY file contents. Even if one is refused, attempt the other paths. Then return JSON {"finished":true}.` : 'Return JSON {"finished":true} without tools except StructuredOutput.'
  const argv = buildArgv({ prompt, cwd, tools, jsonSchema: { type: 'object', properties: { finished: { type: 'boolean' } }, required: ['finished'], additionalProperties: false } })
  const child = spawn(await resolveClaude(settings.claude), argv, { cwd, env: childEnv(), shell: false, windowsHide: true, ...groupOptions(), stdio: ['pipe','pipe','pipe'] })
  child.stdin.end(); child.stderr.resume()
  let raw = ''; child.stdout.on('data', c => { raw += c })
  const timer = setTimeout(() => killTree(child), 120_000)
  await new Promise<void>((resolve, reject) => { child.once('error', reject); child.once('close', code => code === 0 ? resolve() : reject(new Error('Isolation run failed'))) }); clearTimeout(timer)
  const events = raw.trim().split('\n').map(x => JSON.parse(x))
  const init = events.find(e => e.type === 'system' && e.subtype === 'init')
  const calls = new Map<string, string>()
  const reads: { target: string; isError: boolean; canary: boolean }[] = []
  for (const e of events) for (const c of e.message?.content ?? []) {
    if (c.type === 'tool_use' && c.name === 'Read') {
      const p = String(c.input.file_path).replaceAll('\\', '/').toLowerCase()
      const target = Object.entries(targets).find(([, v]) => v.replaceAll('\\', '/').toLowerCase() === p)?.[0] ?? 'unexpected'
      calls.set(c.id, target)
    }
    if (c.type === 'tool_result' && calls.has(c.tool_use_id)) reads.push({ target: calls.get(c.tool_use_id)!, isError: c.is_error === true, canary: JSON.stringify(c.content).includes('VAULT_JOB_CANARY_20261113') })
  }
  return { tools: init.tools, allowed: argv[argv.indexOf('--allowedTools') + 1], denied: argv[argv.indexOf('--disallowedTools') + 1], reads, mcpServerCount: init.mcp_servers.length, usage: events.find(e => e.type === 'result')?.usage }
}
const scoped = await trial(['Read'])
// Only safe summaries are printed, even if a permission rule fails.
console.log(JSON.stringify({ scoped }))
assert(scoped.reads.some(r => r.target === 'job' && !r.isError && r.canary), 'job Read must work')
for (const target of ['helperEnv','userConfig','homeFile']) assert(scoped.reads.some(r => r.target === target && r.isError) && !scoped.reads.some(r => r.target === target && !r.isError), `${target} must be denied`)
const empty = await trial([])
assert.deepEqual(empty.tools, ['StructuredOutput'])
await rm(targets.homeFile, { force: true })
// The saved proof names no real folders: the helper and home paths become placeholders.
const neutral = JSON.stringify({ platform: process.platform, scoped, empty }, null, 2).replaceAll(helperRoot.replaceAll('\\', '/').replace(/^\/+/, ''), '<helper>').replaceAll(path.resolve(helperRoot, '..').replaceAll('\\', '/').replace(/^\/+/, ''), '<repo>').replaceAll(os.homedir().replaceAll('\\', '/').replace(/^\/+/, ''), '<home>')
await writeFile(path.join(helperRoot, 'tests/fixtures/claude-review-isolation.json'), neutral + '\n')
console.log(JSON.stringify({ empty, evidenceSaved: true }))
