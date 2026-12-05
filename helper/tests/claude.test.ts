import { afterEach, expect, test } from 'vitest'
import { readFile, rm } from 'node:fs/promises'
import path from 'node:path'
import os from 'node:os'
import { buildArgv, deniedReads, pathRule, runClaude } from '../src/claude/run'
import { helperRoot, repoRoot } from '../src/config'
import { parseStream } from '../src/claude/stream'

const root = path.resolve('tests/.tmp/claude')
afterEach(async () => { await rm(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 30 }) })
test.each([[], ['WebFetch'], ['WebSearch'], ['Read'], ['WebFetch','WebSearch'], ['WebFetch','Read'], ['WebSearch','Read'], ['WebFetch','WebSearch','Read']] as const)('Claude argv pins isolated scoped permissions for %j', (...values) => {
  const tools = values as ('WebFetch'|'WebSearch'|'Read')[]
  const rule = (p: string) => '//' + p.replaceAll('\\', '/').replace(/^\/+/, '')
  const home = rule(os.homedir()); const helper = rule(helperRoot); const repo = rule(repoRoot)
  expect(buildArgv({ prompt: 'untrusted text', cwd: root, tools, jsonSchema: { type: 'object' } }, 'sonnet')).toEqual([
    '-p', 'untrusted text', '--output-format', 'stream-json', '--verbose', '--model', 'sonnet',
    '--permission-mode', 'dontAsk', '--allowedTools', tools.map(t => t === 'Read' ? `Read(${rule(root)}/**)` : t).join(','), '--disallowedTools', ['Bash','Write','Edit','NotebookEdit','Task', ...[`${helper}/.env`, `${helper}/.data/**`, `${helper}/src/**`, ...['.ssh','.aws','.claude','.codex','.config','.gnupg'].map(d => `${home}/${d}/**`), `${home}/.claude.json`, `${repo}/web/.env*`, `${repo}/.data/**`, `${repo}/web/.data/**`].map(p => `Read(${p})`)].join(','),
    '--setting-sources', 'project', '--settings', '{"disableAllHooks":true}', '--strict-mcp-config', '--mcp-config', '{"mcpServers":{}}', '--no-session-persistence',
    '--json-schema', '{"type":"object"}',
    '--tools', tools.join(','),
  ])
})
test('stream parser extracts tool steps, structured result and token usage', async () => {
  const labels: string[] = []
  const result = parseStream(await readFile('tests/fixtures/sample-stream.jsonl', 'utf8'), label => labels.push(label))
  expect(labels).toEqual(['Reading example.com', 'Searching “diagram skill”', 'Looking at the screenshot'])
  expect(result).toMatchObject({ json: { title: 'Example' }, text: 'Done', usage: { input_tokens: 12, cache_read_input_tokens: 30 }, costUsd: 0.012 })
})
test('runner replays chunked stream and appends usage with job id', async () => {
  const result = await runClaude({ prompt: 'test', cwd: root, tools: [], jobId: 'fixture-job' }, {
    bin: process.execPath, leadingArgs: [path.resolve('tests/fixtures/replay.mjs'), path.resolve('tests/fixtures/sample-stream.jsonl')], dataDir: root,
  })
  expect(result.json).toEqual({ title: 'Example' })
  const usage = JSON.parse((await readFile(path.join(root, 'usage.jsonl'), 'utf8')).trim())
  expect(usage).toMatchObject({ jobId: 'fixture-job', input_tokens: 12, output_tokens: 8, costUsd: 0.012 })
})
test('timeout kills the process and rejects rather than hanging a job', async () => {
  await expect(runClaude({ prompt: 'test', cwd: root, tools: [], timeoutMs: 120 }, {
    bin: process.execPath, leadingArgs: [path.resolve('tests/fixtures/replay.mjs'), 'hang'], dataDir: root,
  })).rejects.toThrow('timed out')
}, 5000)
test('malformed or unsuccessful streams fail clearly', () => {
  expect(() => parseStream('{bad}\n')).toThrow('Invalid Claude stream')
  expect(() => parseStream('{"type":"result","is_error":true,"result":"Not logged in"}\n')).toThrow('Claude could not complete')
})
test('large prompts travel over stdin without shell parsing or truncation', async () => {
  const prompt = 'untrusted "$() & | < > text\n'.repeat(350)
  const result = await runClaude({ prompt, cwd: root, tools: [] }, { bin: process.execPath, leadingArgs: [path.resolve('tests/fixtures/stdin.mjs')], dataDir: root })
  expect(result.json).toEqual({ characters: prompt.length })
})
test('recorded real subscription stream contains a tool step, JSON and usage', async () => {
  const steps: string[] = []
  const result = parseStream(await readFile('tests/fixtures/stream.jsonl', 'utf8'), s => steps.push(s))
  expect(steps.length).toBeGreaterThan(0); expect(result.json).toBeTypeOf('object')
  expect(result.usage.input_tokens + result.usage.cache_read_input_tokens).toBeGreaterThan(0)
  expect(result.usage.output_tokens).toBeGreaterThan(0)
})
test('recorded isolation proof has no orchestration tools, user plugins or hooks', async () => {
  const proof = JSON.parse(await readFile('tests/fixtures/claude-isolation.json', 'utf8'))
  expect(proof.tools).toEqual(['Read','StructuredOutput'])
  expect(proof.mcpServerCount).toBe(0); expect(proof.hookEventCount).toBe(0)
  expect(proof.pluginSources.every((source: string) => source.endsWith('@builtin'))).toBe(true)
})
test('real permission fixture proves scoped Read denial and empty tool isolation', async () => {
  const proof = JSON.parse(await readFile('tests/fixtures/claude-review-isolation.json', 'utf8'))
  expect(proof.scoped.reads).toEqual(expect.arrayContaining([
    expect.objectContaining({ target: 'job', isError: false, canary: true }),
    expect.objectContaining({ target: 'helperEnv', isError: true }),
    expect.objectContaining({ target: 'userConfig', isError: true }),
  ]))
  expect(proof.empty.tools).toEqual(['StructuredOutput'])
})

test('strips the zod $schema draft tag the Claude CLI cannot resolve', async () => {
  const { z } = await import('zod')
  const argv = buildArgv({ prompt: 'p', cwd: '.work/x', tools: [], jsonSchema: z.toJSONSchema(z.object({ a: z.string() })) })
  const schema = JSON.parse(argv[argv.indexOf('--json-schema') + 1])
  expect(schema.$schema).toBeUndefined()
  expect(schema.properties.a.type).toBe('string')
})

test('permission rules use the absolute //path form on each OS and never deny the whole home folder', () => {
  expect(pathRule('/Users/ana/vault/helper/.work/job', 'darwin')).toBe('//Users/ana/vault/helper/.work/job')
  expect(pathRule('C:\\vault\\helper\\.work\\job', 'win32')).toBe('//C:/vault/helper/.work/job')
  const mac = deniedReads('darwin', '/Users/ana', '/Users/ana/Code/vault/helper', '/Users/ana/Code/vault')
  expect(mac).toContain('Read(//Users/ana/.ssh/**)'); expect(mac).toContain('Read(//Users/ana/Code/vault/web/.env*)')
  expect(mac).not.toContain('Read(//Users/**)'); expect(mac).not.toContain('Read(//Users/ana/**)')
  const win = deniedReads('win32', 'C:\\Users\\ana', 'C:\\vault\\helper', 'C:\\vault')
  expect(win).toContain('Read(//C:/Users/ana/.claude.json)'); expect(win).toContain('Read(//C:/vault/helper/.env)')
  expect(win.some(rule => rule === 'Read(//C:/Users/**)')).toBe(false)
})
