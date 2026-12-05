import path from 'node:path'
import { access,constants,mkdir,writeFile,rename } from 'node:fs/promises'
import { settings } from './config'
import { VaultApi } from './api'
import { scanSkills } from './scan/skills'
import { scanRepos } from './scan/repos'
import { scanMcp } from './scan/mcp'
import { readJson,type ScannedItem } from './scan/common'
import { PageCache,mapLimit } from './pages/cache'
import { preparePages,SyncYieldError } from './pages/batch'
import type { PageRunner } from './pages/repoPage'
import { repoCover,cachedUpload } from './pages/covers'
import { sanitizeItem } from './validate'
import { fitItemsPayload } from './limits'
import type { MineItemInput } from './contracts'
import { warnOnce } from './tools'

export function fitSyncPayload(kind: 'skill'|'repo'|'mcp',items: MineItemInput[],allowEmpty: boolean) {
  return fitItemsPayload({kind,items,...(allowEmpty?{allowEmpty:true}:{})})
}
interface SyncOptions {
  sources?: Pick<typeof settings,'skillsDir'|'pluginsFile'|'mcpConfig'|'repoRoots'|'dataDir'>
  importMine?: boolean
  scanSkills?: typeof scanSkills; scanRepos?: typeof scanRepos; scanMcp?: typeof scanMcp
  run?: PageRunner; jobWaiting?: ()=>Promise<boolean>
}
export async function syncMine(api = new VaultApi(),opts: SyncOptions = {}): Promise<Record<string,unknown>> {
  const sources=opts.sources ?? settings
  if(!(opts.importMine ?? settings.owner.importMine)) {warnOnce('import-mine','Mine sync is off (importMine is false in vault.config.json).');return {skipped:true}}
  const jobWaiting=opts.jobWaiting ?? (async()=>false)
  // A source that does not exist yet (no skills, no MCP config) scans as empty, and the shrink
  // guard below refuses to post a kind that drops by half. One that exists but cannot be read
  // stops the sync, so a permissions problem never deletes Mine items.
  for (const file of [sources.skillsDir,sources.pluginsFile,sources.mcpConfig,...sources.repoRoots]) {
    try {await access(file,constants.R_OK)} catch (error: any) {
      if (error?.code==='ENOENT') {warnOnce(`missing:${file}`,`Sync: ${file} does not exist; treating it as empty.`);continue}
      console.warn(`Sync skipped: required source is unreadable: ${file}`);return {skipped:true}
    }
  }
  if (!sources.repoRoots.length) warnOnce('no-repo-roots','Sync: no repository folders found. Set REPO_ROOTS in helper/.env to list yours.')
  const cache=new PageCache(path.join(sources.dataDir,'pages.json'))
  const stateFile=path.join(sources.dataDir,'sync-state.json')
  const upload=cachedUpload(api.upload,path.join(sources.dataDir,'covers.json'))
  const state=await readJson(stateFile)
  const results: Record<string,unknown>={}
  try {
    if (await jobWaiting()) throw new SyncYieldError()
    const skills=await (opts.scanSkills ?? scanSkills)(sources)
    const repos=await (opts.scanRepos ?? scanRepos)({roots:sources.repoRoots,cacheFile:path.join(sources.dataDir,'github-readmes.json')})
    const mcp=await (opts.scanMcp ?? scanMcp)({configFile:sources.mcpConfig,pluginsFile:sources.pluginsFile})
    const generated=await preparePages([...skills,...repos],cache,opts.run,jobWaiting)
    const pages=await mapLimit(generated,4,async item=>{
      if(item.kind==='repo') item.cover_url=await repoCover(item.source?.readme ?? '',item.meta.local_path,item.meta.github,upload)
      return item
    })
    for(const kind of ['skill','repo','mcp'] as const) {
      if(await jobWaiting()) throw new SyncYieldError()
      const items=(kind==='mcp'?mcp:pages.filter(x=>x.kind===kind)).map(({source,...item})=>sanitizeItem(item))
      const previous=Number.isInteger(state[kind]) && state[kind]>=0 ? state[kind] as number : undefined
      if((previous!==undefined && items.length<previous/2) || (!items.length && previous!==0)) {
        console.warn(`Sync skipped for ${kind}: refusing shrink from ${previous ?? 'unknown'} to ${items.length}.`);continue
      }
      let payload: ReturnType<typeof fitSyncPayload>
      try {payload=fitSyncPayload(kind,items,!items.length && previous===0)}
      catch {console.warn(`Sync skipped for ${kind}: snapshot exceeds 4 MB.`);continue}
      const response=await api.post('/sync',payload)
      state[kind]=items.length
      await mkdir(sources.dataDir,{recursive:true});await writeFile(`${stateFile}.tmp`,JSON.stringify(state,null,2));await rename(`${stateFile}.tmp`,stateFile)
      results[kind]={count:items.length,...response}
      console.log(`Synced ${kind}: ${JSON.stringify(results[kind])}`)
    }
  } catch(error) {
    if(error instanceof SyncYieldError) {console.log(error.message);return {...results,skipped:true}}
    throw error
  }
  return results
}
