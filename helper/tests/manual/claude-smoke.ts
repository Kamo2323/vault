import path from 'node:path'
import { mkdir, writeFile, readFile } from 'node:fs/promises'
import { runClaude } from '../../src/claude/run'
import { settings, helperRoot } from '../../src/config'
import { VaultApi } from '../../src/api'
import os from 'node:os'
import { chromium } from 'playwright-core'
import { childEnv } from '../../src/process'

try {
  await new VaultApi().post('/heartbeat', { version: '1.0.0', host: os.hostname() })
  console.log('Authenticated heartbeat: 200. Run npm run sync, npm run add -- <url>, then tests/manual/work-once.ts instead.')
} catch {
  console.log('Authenticated heartbeat unavailable. Sync and real add were not run.')
  const dir = path.join(settings.workDir, 'smoke'); await mkdir(dir, { recursive: true })
  const image = path.join(dir, 'screenshot.png')
  const browser = await chromium.launch({ channel: 'chrome', headless: true, env: childEnv() })
  try {
    const page = await browser.newPage({ viewport: { width: 300, height: 160 } })
    await page.setContent('<html><body style="background:#14251b;color:#eee;font:24px sans-serif"><p>Headless smoke test</p></body></html>')
    await page.screenshot({ path: image })
  } finally { await browser.close() }
  const raw = path.join(dir, 'stream.jsonl')
  const result = await runClaude({ prompt: `Read the local screenshot at ${image} using Read, then return {"title":"Headless smoke test","read_image":true}. This is a headless login smoke test. Do not use any other tools.`, cwd: dir, tools: ['Read'], jsonSchema: { type: 'object', properties: { title: { type: 'string' }, read_image: { type: 'boolean' } }, required: ['title','read_image'], additionalProperties: false }, onStep: console.log, jobId: 'headless-smoke', recordStreamPath: raw })
  const lines = (await readFile(raw, 'utf8')).trim().split('\n').map(line => JSON.parse(line))
  const init = lines.find(e => e.type === 'system' && e.subtype === 'init')
  console.log(JSON.stringify({ init: { tools: init?.tools, mcp_servers: init?.mcp_servers, plugins: init?.plugins, model: init?.model, apiKeySource: init?.apiKeySource }, hookEvents: lines.filter(e => String(e.subtype ?? '').includes('hook')).length, result: result.json, usage: result.usage, costUsd: result.costUsd }))
  // Preserve real parser input while removing account/session/runtime identifiers.
  const unexpected = (init?.tools ?? []).filter((t: string) => !['Read', 'StructuredOutput'].includes(t))
  if (unexpected.length || init?.mcp_servers?.length || lines.some(e => String(e.subtype ?? '').includes('hook'))) throw new Error('Claude isolation verification failed.')
  if ((result.json as any)?.read_image !== true) throw new Error('Claude did not read the smoke-test screenshot successfully.')
  await writeFile(path.join(helperRoot, 'tests', 'fixtures', 'claude-isolation.json'), JSON.stringify({ tools: init.tools, mcpServerCount: init.mcp_servers.length, pluginSources: init.plugins.map((p: any) => p.source), hookEventCount: lines.filter(e => String(e.subtype ?? '').includes('hook')).length }, null, 2) + '\n')
  const fixture = lines.filter(e => e.type === 'assistant' || e.type === 'result').map(e => e.type === 'assistant' ? { type: 'assistant', message: { content: e.message.content.filter((c: any) => c.type !== 'thinking') } } : { type: 'result', subtype: e.subtype, result: e.result, structured_output: e.structured_output, usage: e.usage, total_cost_usd: e.total_cost_usd })
  await writeFile(path.join(helperRoot, 'tests', 'fixtures', 'stream.jsonl'), fixture.map(e => JSON.stringify(e)).join('\n') + '\n')
  console.log((await readFile(path.join(settings.dataDir, 'usage.jsonl'), 'utf8')).trim().split('\n').at(-1))
}
