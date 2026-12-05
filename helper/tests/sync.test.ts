import { afterEach,beforeEach,expect,test,vi } from 'vitest'
import { chmod,mkdir,writeFile,rm,readFile } from 'node:fs/promises'
import path from 'node:path'
import { syncMine,fitSyncPayload } from '../src/sync'
import { BODY_BUDGET } from '../src/limits'
import { settings } from '../src/config'
import { startLoop } from '../src/loop'
vi.mock('../src/scan/skills',()=>({scanSkills:vi.fn(async()=>{throw new Error('Test scanner injection required')})}))
vi.mock('../src/scan/repos',()=>({scanRepos:vi.fn(async()=>{throw new Error('Test scanner injection required')})}))
vi.mock('../src/scan/mcp',()=>({scanMcp:vi.fn(async()=>{throw new Error('Test scanner injection required')})}))

const root=path.resolve('tests/.tmp/sync')
const sources={skillsDir:path.join(root,'skills'),pluginsFile:path.join(root,'plugins.json'),mcpConfig:path.join(root,'claude.json'),repoRoots:[path.join(root,'repos')],dataDir:root}
const input=(i=0)=>({local_key:`skill:plugin:test:${i}`,kind:'skill' as const,title:`Skill ${i}`,tagline:'T',description:'D',body_md:'B',cover_url:null,match_keys:[],meta:{group:'plugin'},source:{skillMd:'# Skill'}})
beforeEach(async()=>{await mkdir(sources.skillsDir,{recursive:true});await mkdir(sources.repoRoots[0],{recursive:true});await writeFile(sources.pluginsFile,'{}');await writeFile(sources.mcpConfig,'{}')})
afterEach(async()=>{vi.restoreAllMocks();await rm(root,{recursive:true,force:true,maxRetries:10})})
function setup(skills=[input()]) {
  const post=vi.fn(async(_route:string,_body:any)=>({ok:true})); const api={post,upload:vi.fn()} as any
  const opts={sources,importMine:true,scanSkills:vi.fn(async()=>skills),scanRepos:vi.fn(async()=>[]),scanMcp:vi.fn(async()=>[])}
  return {post,api,opts}
}
test('successful sync persists per-kind counts and refuses >50 percent shrink or an empty snapshot',async()=>{
  const {post,api,opts}=setup(Array.from({length:10},(_,i)=>input(i)))
  await writeFile(path.join(root,'sync-state.json'),JSON.stringify({skill:10,repo:0,mcp:0}))
  await syncMine(api,opts)
  expect(JSON.parse(await readFile(path.join(root,'sync-state.json'),'utf8'))).toMatchObject({skill:10,repo:0,mcp:0})
  opts.scanSkills.mockResolvedValue([input()]);post.mockClear();await syncMine(api,opts)
  expect(post.mock.calls.filter(([,b]:any)=>b.kind==='skill')).toHaveLength(0)
  opts.scanSkills.mockResolvedValue([]);post.mockClear();await syncMine(api,opts)
  expect(post.mock.calls.filter(([,b]:any)=>b.kind==='skill')).toHaveLength(0)
  expect(post.mock.calls.filter(([,b]:any)=>b.items.length===0).every(([,b]:any)=>b.allowEmpty===true)).toBe(true)
})
test.skipIf(process.platform==='win32')('unreadable source refuses all posts; failed post never updates successful count',async()=>{
  const {post,api,opts}=setup()
  await chmod(sources.skillsDir,0o000)
  try {await syncMine(api,opts);expect(post).not.toHaveBeenCalled()} finally {await chmod(sources.skillsDir,0o755)}
await writeFile(path.join(root,'sync-state.json'),JSON.stringify({skill:4}))
  opts.scanSkills.mockResolvedValue([input(),input(1),input(2),input(3),input(4)])
  post.mockRejectedValue(new Error('offline'));await expect(syncMine(api,opts)).rejects.toThrow('offline')
  expect(JSON.parse(await readFile(path.join(root,'sync-state.json'),'utf8')).skill).toBe(4)
})
test('first empty scan without previous successful zero never posts an empty set',async()=>{
  const {post,api,opts}=setup([]);await syncMine(api,opts);expect(post).not.toHaveBeenCalled()
})
test('150 long pages including escaped text fit one replacement snapshot under 4 MB',()=>{
  const payload=fitSyncPayload('skill',Array.from({length:150},(_,i)=>({...input(i),body_md:'\u0000'.repeat(40000)})),false)
  expect(Buffer.byteLength(JSON.stringify(payload))).toBeLessThan(BODY_BUDGET)
  expect(payload.items).toHaveLength(150);expect(payload.items[149].local_key).toBe('skill:plugin:test:149')
})
test('sync never starts generation when a job is waiting',async()=>{
  const {post,api,opts}=setup();const run=vi.fn()
  const personal={...input(),meta:{group:'Your skills'}};opts.scanSkills.mockResolvedValue([personal])
  await syncMine(api,{...opts,run,jobWaiting:async()=>true})
  expect(run).not.toHaveBeenCalled();expect(post).not.toHaveBeenCalled()
})
test('loop claims queued jobs before scheduled sync and yields to a claimed job between batches',async()=>{
  const controller=new AbortController();const order:string[]=[];let claims=0
  const api={post:vi.fn(async(route:string)=>{order.push(route);if(route==='/jobs/claim'){claims++;return {job:claims===1||claims===3?{id:`job-${claims}`} : null}};return {}})} as any
  const handler=vi.fn(async()=>{order.push('handled')})
  const sync=vi.fn(async(_api:any,opts:any)=>{order.push('sync');expect(await opts.jobWaiting()).toBe(true);controller.abort();return {skipped:true}})
  const stop=setTimeout(()=>controller.abort(),100)
  try { await startLoop(api,controller.signal,{handler,sync,workDir:path.join(root,'work')}) } finally {clearTimeout(stop)}
  expect(order.indexOf('handled')).toBeLessThan(order.indexOf('sync'));expect(handler).toHaveBeenCalledTimes(2)
})
test('idle loop waits a minute between empty job checks and heartbeats every 3 minutes',async()=>{
  const controller=new AbortController();const waits:number[]=[]
  const api={post:vi.fn(async(route:string)=>route==='/jobs/claim'?{job:null}:{})} as any
  const sleep=vi.fn(async(ms:number)=>{waits.push(ms);if(waits.length===2)controller.abort()})
  const sync=vi.fn(async()=>({skipped:true}))
  const interval=vi.spyOn(globalThis,'setInterval')
  await startLoop(api,controller.signal,{handler:vi.fn(),sync,sleep,workDir:path.join(root,'work')})
  expect(waits).toEqual([60_000,60_000])
  expect(api.post.mock.calls.filter(([r]:any)=>r==='/jobs/claim')).toHaveLength(2)
  expect(interval.mock.calls.some(([,ms])=>ms===180_000)).toBe(true)
})
test('repo covers upload once and reuse the stored URL on later syncs',async()=>{
  const repo=path.join(sources.repoRoots[0],'r');await mkdir(repo,{recursive:true});await writeFile(path.join(repo,'cover.png'),'png-bytes')
  const repoItem={local_key:'repo:r',kind:'repo' as const,title:'R',tagline:'T',description:'D',body_md:'B',cover_url:null,match_keys:[],meta:{local_path:repo},source:{readme:'![c](cover.png)'}}
  const {post,api,opts}=setup();(opts.scanRepos as any).mockResolvedValue([repoItem])
  api.upload.mockResolvedValue('https://blob.example/cover-abc.png')
  const run=vi.fn(async()=>({title:'R',tagline:'T',description:'D',body_md:'B',labels:[]}))
  await syncMine(api,{...opts,run:run as any});await syncMine(api,{...opts,run:run as any})
  expect(api.upload).toHaveBeenCalledTimes(1)
  const sent=post.mock.calls.filter(([r,b]:any)=>r==='/sync'&&b.kind==='repo').map(([,b]:any)=>b.items[0]?.cover_url)
  expect(sent).toEqual(['https://blob.example/cover-abc.png','https://blob.example/cover-abc.png'])
})

test('a source that does not exist yet scans as empty instead of stopping the sync',async()=>{
  const {post,api,opts}=setup()
  await rm(sources.skillsDir,{recursive:true});await rm(sources.mcpConfig)
  await syncMine(api,opts)
  expect(post.mock.calls.some(([,b]:any)=>b.kind==='skill')).toBe(true)
})
test('importMine false skips the whole Mine sync',async()=>{
  const {post,api,opts}=setup()
  expect(await syncMine(api,{...opts,importMine:false})).toEqual({skipped:true})
  expect(post).not.toHaveBeenCalled();expect(opts.scanSkills).not.toHaveBeenCalled()
})
