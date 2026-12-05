// One tiny real call per research CLI (spends a little usage). Usage:
//   npx tsx tests/manual/research-smoke.ts [claude|codex|both]
import path from 'node:path'
import { z } from 'zod'
import { helperRoot } from '../../src/config'
import { runClaude } from '../../src/claude/run'
import { runCodex } from '../../src/claude/codex'

const which = process.argv[2] ?? 'both'
const schema = z.toJSONSchema(z.object({ capital: z.string(), note: z.string().optional() }))
const opts = { prompt: 'What is the capital of France? Return JSON.', cwd: path.join(helperRoot, '.work', 'research-smoke'), tools: [] as [], jsonSchema: schema, timeoutMs: 180_000, jobId: 'research-smoke', onStep: (s: string) => console.log(`step: ${s}`) }
for (const [name, run] of [['claude', runClaude], ['codex', runCodex]] as const) {
  if (which !== 'both' && which !== name) continue
  const started = Date.now()
  const result = await run(opts)
  console.log(JSON.stringify({ cli: name, ms: Date.now() - started, json: result.json, usage: result.usage, costUsd: result.costUsd }))
}
