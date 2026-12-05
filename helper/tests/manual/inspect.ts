import { scanSkills } from '../../src/scan/skills'
import { scanRepos } from '../../src/scan/repos'
import { scanMcp } from '../../src/scan/mcp'
import { settings } from '../../src/config'
import { VaultApi } from '../../src/api'
import os from 'node:os'
const skills = await scanSkills(settings)
const repos = await scanRepos({ roots: settings.repoRoots })
const mcp = await scanMcp({ configFile: settings.mcpConfig, pluginsFile: settings.pluginsFile })
console.log(JSON.stringify({ skills: skills.length, personalSkills: skills.filter(x => x.meta.group?.startsWith('Your skills')).length, repos: repos.length, localRepos: repos.filter(x => x.meta.local_path).length, mcp: mcp.length }))
try { await new VaultApi().post('/heartbeat', { version: '1.0.0', host: os.hostname() }); console.log('Authenticated heartbeat: 200') }
catch (e) { console.log(`Authenticated heartbeat: ${e instanceof Error ? e.message : 'unavailable'}`) }
