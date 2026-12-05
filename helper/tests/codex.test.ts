import { afterEach, expect, test } from 'vitest'
import { readFile, readdir, rm, writeFile, mkdir } from 'node:fs/promises'
import path from 'node:path'
import { z } from 'zod'
import { buildCodexArgv, CodexParser, CODEX_DISABLED_FEATURES, dropOptionalNulls, runCodex, strictSchema } from '../src/claude/codex'
import { pickResearchCli, NO_RESEARCH_CLI } from '../src/claude/research'
import { researchJsonSchema } from '../src/claude/schema'

const root = path.resolve('tests/.tmp/codex')
const replay = path.resolve('tests/fixtures/replay.mjs'); const stream = path.resolve('tests/fixtures/codex-stream.jsonl')
afterEach(async () => { await rm(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 30 }) })

test('codex argv: read-only sandbox, no user config, every exec feature off, prompt on stdin', () => {
  const args = buildCodexArgv({ prompt: 'untrusted', cwd: root, tools: [] }, { schemaFile: '/s.json' }, '')
  expect(args.slice(0, 2)).toEqual(['exec', '--json'])
  expect(args).toEqual(expect.arrayContaining(['--ephemeral', '--skip-git-repo-check', '--ignore-user-config', '--ignore-rules', '--output-schema', '/s.json']))
  expect(args[args.indexOf('--sandbox') + 1]).toBe('read-only')
  expect(args).toContain('approval_policy="never"'); expect(args).toContain('web_search="disabled"')
  for (const feature of ['shell_tool', 'unified_exec', 'code_mode_host', 'multi_agent', 'plugins', 'hooks', 'memories']) expect(CODEX_DISABLED_FEATURES).toContain(feature)
  expect(args.filter(a => a === '--disable')).toHaveLength(CODEX_DISABLED_FEATURES.length)
  expect(args[args.indexOf('-C') + 1]).toBe(root)
  expect(args.at(-1)).toBe('-'); expect(args).not.toContain('untrusted'); expect(args).not.toContain('-m')
  expect(buildCodexArgv({ prompt: 'p', cwd: root, tools: ['WebSearch'] }, {}, 'gpt-x')).toEqual(expect.arrayContaining(['web_search="live"', '-m', 'gpt-x']))
  expect(buildCodexArgv({ prompt: 'p', cwd: root, tools: ['Read'] }, { images: ['/a.png'] })).toEqual(expect.arrayContaining(['-i', '/a.png']))
})
test('strict schema closes every object, requires every property, and optional ones come back without nulls', () => {
  const strict = strictSchema(researchJsonSchema) as any
  expect(strict.$schema).toBeUndefined()
  const item = strict.properties.items.items
  expect(item.additionalProperties).toBe(false)
  expect(item.required).toEqual(Object.keys(item.properties))
  expect(item.properties.creator).toEqual({ anyOf: [{ type: 'string' }, { type: 'null' }] })
  expect(JSON.stringify(strict)).not.toContain('"default"')
  const schema = z.object({ a: z.string(), b: z.string().optional(), c: z.string().nullable() })
  const json = z.toJSONSchema(schema)
  expect(schema.parse(dropOptionalNulls({ a: 'x', b: null, c: null }, json))).toEqual({ a: 'x', c: null })
})
test('codex stream parser reports web steps, last message JSON and usage', () => {
  const labels: string[] = []
  const parser = new CodexParser(l => labels.push(l))
  return readFile(stream, 'utf8').then(text => {
    parser.push(text)
    const result = parser.finish({ type: 'object', properties: { title: { type: 'string' }, creator: { type: 'string' } }, required: ['title'] })
    expect(labels).toEqual(['Searching “diagram skill”', 'Reading example.com'])
    expect(result).toEqual({ json: { title: 'Example' }, text: '{"title":"Example","creator":null}', usage: { input_tokens: 12, cache_creation_input_tokens: 0, cache_read_input_tokens: 30, output_tokens: 8 }, costUsd: null })
  })
})
test('a failed codex turn or a missing final message fails clearly', () => {
  const failed = new CodexParser(); failed.push('{"type":"turn.failed","error":{"message":"usage limit"}}\n')
  expect(() => failed.finish()).toThrow('Codex could not complete this request: usage limit')
  const empty = new CodexParser(); empty.push('{"type":"turn.started"}\n')
  expect(() => empty.finish()).toThrow('Codex ended without a result')
})
test('codex runner replays a stream, removes its schema file and logs usage', async () => {
  const result = await runCodex({ prompt: 'p', cwd: root, tools: [], jobId: 'codex-job', jsonSchema: { type: 'object', properties: { title: { type: 'string' } }, required: ['title'] } }, { bin: process.execPath, leadingArgs: [replay, stream], dataDir: root })
  expect(result.json).toEqual({ title: 'Example' })
  expect((await readdir(root)).filter(f => f.startsWith('.codex-schema'))).toEqual([])
  expect(JSON.parse((await readFile(path.join(root, 'usage.jsonl'), 'utf8')).trim())).toMatchObject({ jobId: 'codex-job', cli: 'codex', output_tokens: 8 })
})
test('codex runner attaches the job images only when Read is allowed', async () => {
  await mkdir(path.join(root, 'shots'), { recursive: true }); await writeFile(path.join(root, 'shots', 'desktop.jpg'), 'x'); await writeFile(path.join(root, 'notes.txt'), 'x')
  const argsFile = path.join(root, 'args.json')
  const echo = path.join(root, 'echo.mjs')
  await writeFile(echo, `import { writeFileSync } from 'node:fs'; writeFileSync(${JSON.stringify(argsFile)}, JSON.stringify(process.argv.slice(2))); process.stdout.write('{"type":"item.completed","item":{"type":"agent_message","text":"ok"}}\\n{"type":"turn.completed","usage":{}}\\n')`)
  await runCodex({ prompt: 'p', cwd: root, tools: ['Read'] }, { bin: process.execPath, leadingArgs: [echo], dataDir: root })
  const args: string[] = JSON.parse(await readFile(argsFile, 'utf8'))
  expect(args[args.indexOf('-i') + 1]).toBe(path.join(root, 'shots', 'desktop.jpg')); expect(args.filter(a => a === '-i')).toHaveLength(1)
  await runCodex({ prompt: 'p', cwd: root, tools: [] }, { bin: process.execPath, leadingArgs: [echo], dataDir: root })
  expect(JSON.parse(await readFile(argsFile, 'utf8'))).not.toContain('-i')
})
test('codex timeout kills the process and rejects', async () => {
  await expect(runCodex({ prompt: 'p', cwd: root, tools: [], timeoutMs: 120 }, { bin: process.execPath, leadingArgs: [replay, 'hang'], dataDir: root })).rejects.toThrow('timed out')
}, 5000)
test('research CLI choice: env wins, else Claude, else Codex, else a clear install message', async () => {
  const only = (...names: string[]) => async (bin: string) => names.includes(bin) ? `/bin/${bin}` : null
  expect(await pickResearchCli('', only('claude', 'codex'))).toEqual({ cli: 'claude', bin: '/bin/claude' })
  expect(await pickResearchCli('', only('codex'))).toEqual({ cli: 'codex', bin: '/bin/codex' })
  expect(await pickResearchCli('codex', only('claude', 'codex'))).toEqual({ cli: 'codex', bin: '/bin/codex' })
  expect(await pickResearchCli('', only())).toEqual({ cli: null, error: NO_RESEARCH_CLI })
  expect(NO_RESEARCH_CLI).toContain('Install Claude Code')
  expect((await pickResearchCli('claude', only('codex'))).cli).toBeNull()
  expect((await pickResearchCli('gemini', only('claude'))).cli).toBeNull()
})
