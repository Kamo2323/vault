// Picks the research CLI: RESEARCH_CLI=claude|codex, otherwise Claude Code when it is
// installed, else Codex. Every caller goes through runResearch.
import { settings } from '../config'
import { findBin, warnOnce } from '../tools'
import { runClaude, type ClaudeOptions } from './run'
import { runCodex } from './codex'
import type { ClaudeResult } from './stream'

export type ResearchCli = 'claude' | 'codex'
export const NO_RESEARCH_CLI = 'No research CLI found. Install Claude Code (https://claude.com/claude-code) or Codex (npm install -g @openai/codex).'
export async function pickResearchCli(choice = settings.researchCli, find: (bin: string) => Promise<string | null> = findBin): Promise<{ cli: ResearchCli; bin: string } | { cli: null; error: string }> {
  if (choice && choice !== 'claude' && choice !== 'codex') return { cli: null, error: `RESEARCH_CLI must be claude or codex, not "${choice}".` }
  const order: ResearchCli[] = choice === 'codex' ? ['codex'] : choice === 'claude' ? ['claude'] : ['claude', 'codex']
  for (const cli of order) {
    const bin = await find(cli === 'claude' ? settings.claude : settings.codex)
    if (bin) return { cli, bin }
  }
  if (choice === 'claude') return { cli: null, error: 'RESEARCH_CLI=claude, but Claude Code was not found. Install it or set CLAUDE_BIN.' }
  if (choice === 'codex') return { cli: null, error: 'RESEARCH_CLI=codex, but Codex was not found. Install it or set CODEX_BIN.' }
  return { cli: null, error: NO_RESEARCH_CLI }
}
export async function runResearch(opts: ClaudeOptions): Promise<ClaudeResult> {
  const picked = await pickResearchCli()
  if (!picked.cli) throw new Error(picked.error)
  if (!settings.researchCli) warnOnce(`research:${picked.cli}`, `Research uses ${picked.cli === 'claude' ? 'Claude Code' : 'Codex'} (${picked.bin}).`)
  return picked.cli === 'claude' ? runClaude(opts, { bin: picked.bin }) : runCodex(opts, { bin: picked.bin })
}
