import { startLoop } from './loop'
import { safeError } from './jobs/add'
import { installShutdown } from './shutdown'
import { pickResearchCli } from './claude/research'
const controller = new AbortController()
installShutdown(process, controller, code => process.exit(code))
const picked = await pickResearchCli()
console.log(picked.cli ? `Research CLI: ${picked.cli === 'claude' ? 'Claude Code' : 'Codex'} (${picked.bin})` : `${picked.error} Jobs that need research will fail until one is installed.`)
startLoop(undefined, controller.signal).catch(e => { console.error(safeError(e)); process.exitCode = 1 })
