import { afterEach, expect, test, vi } from 'vitest'
import { mkdir, rm, writeFile, symlink } from 'node:fs/promises'
import path from 'node:path'
import { PageCache, contentHash, mapLimit } from '../src/pages/cache'
import { skillPage } from '../src/pages/skillPage'
import { repoPage, pageHash } from '../src/pages/repoPage'
import { preparePages } from '../src/pages/batch'
import { repoCover } from '../src/pages/covers'
import type { ScannedItem } from '../src/scan/common'

const root = path.resolve('tests/.tmp/pages')
afterEach(async () => { await rm(root, { recursive: true, force: true }) })
const item = (group = 'Your skills'): ScannedItem => ({ kind: 'skill', local_key: 'skill:own:draw', title: 'Draw', tagline: '', description: 'Draw diagrams. Use when visualising ideas.', body_md: '', cover_url: null, match_keys: [], meta: { group, local_path: root }, source: { skillMd: '---\nname: Draw\ndescription: Draw diagrams. Use when visualising ideas.\n---\nDraw diagrams.' } })

test('plugin pages are deterministic and never call Claude', async () => {
  const run = vi.fn(); const result = await skillPage(item('tools'), new PageCache(path.join(root, 'pages.json')), run)
  expect(run).not.toHaveBeenCalled()
  expect(result.body_md).toContain('## What it does')
  expect(result.body_md).toContain('## When it kicks in')
  expect(result.body_md).toContain(root)
  expect(result.tagline).toBe('Draw diagrams.')
})

test('personal pages persist across cache instances and invalidate on content hash', async () => {
  const run = vi.fn(async () => ({ json: { tagline: 'Draw ideas', description: 'Diagramming', body_md: '## What it is\n\nDrawing', stack: [], run_command: '' } }))
  const cacheFile = path.join(root, 'pages.json')
  await skillPage(item(), new PageCache(cacheFile), run)
  await skillPage(item(), new PageCache(cacheFile), run)
  expect(run).toHaveBeenCalledTimes(1)
  const changed = item(); changed.source!.skillMd += 'new instructions'
  await skillPage(changed, new PageCache(cacheFile), run)
  expect(run).toHaveBeenCalledTimes(2)
  expect(contentHash({ readme: 'a', head: '1' })).not.toBe(contentHash({ readme: 'a', head: '2' }))
})

test('repo page passes source evidence and keeps local metadata', async () => {
  const repo = { ...item(), kind: 'repo' as const, source: { readme: '# Readme', packageJson: '{"name":"draw"}', tree: ['src'], commits: 'Fix render', head: 'abc' } }
  const run = vi.fn(async (opts: any) => { expect(opts.prompt).toContain('Fix render'); return { json: { tagline: 'Draw', description: 'Draw', body_md: '## What it is\n\nDraw', stack: ['TypeScript'], run_command: 'npm run dev' } } })
  const result = await repoPage(repo, new PageCache(path.join(root, 'pages.json')), run)
  expect(result.meta).toMatchObject({ local_path: root, stack: ['TypeScript'], run_command: 'npm run dev' })
})

test('covers upload local README image, keep absolute images, and use public GitHub fallback', async () => {
  await mkdir(root, { recursive: true }); await writeFile(path.join(root, 'cover.png'), Buffer.from('image'))
  const upload = vi.fn(async () => '/api/files/cover.png')
  expect(await repoCover('![Cover](cover.png)', root, { full_name: 'o/r', url: '', private: false }, upload)).toBe('/api/files/cover.png')
  expect(upload).toHaveBeenCalledTimes(1)
  expect(await repoCover('<img src="https://example.com/a.png">', root, undefined, upload)).toBe('https://example.com/a.png')
  expect(await repoCover('', root, { full_name: 'o/r', url: '' }, upload)).toBe('https://opengraph.githubassets.com/1/o/r')
  expect(await repoCover('', root, { full_name: 'o/r', url: '', private: true }, upload)).toBeNull()
})
test('README covers cannot upload config files or follow junctions out of the repo', async () => {
  const repo = path.join(root, 'repo'); const outside = path.join(root, 'outside')
  await mkdir(repo, { recursive: true }); await mkdir(outside, { recursive: true })
  await writeFile(path.join(repo, '.env'), 'fixture-secret')
  await writeFile(path.join(outside, 'private.png'), 'fixture-secret')
  await symlink(outside, path.join(repo, 'linked'), process.platform === 'win32' ? 'junction' : 'dir')
  const upload = vi.fn(async () => '/file')
  expect(await repoCover('![x](.env)', repo, undefined, upload)).toBeNull()
  expect(await repoCover('![x](linked/private.png)', repo, undefined, upload)).toBeNull()
  expect(upload).not.toHaveBeenCalled()
})

test('page generation runs at most four calls concurrently', async () => {
  let active = 0; let peak = 0
  const out = await mapLimit([1,2,3,4,5,6,7,8], 4, async n => { active++; peak = Math.max(peak, active); await new Promise(r => setTimeout(r, 5)); active--; return n })
  expect(peak).toBe(4); expect(out).toEqual([1,2,3,4,5,6,7,8])
})
test('sync batches personal pages to keep subscription runs few and caches each source', async () => {
  const items = Array.from({ length: 23 }, (_, i) => ({ ...item(), local_key: `skill:own:skill-${i}`, title: `Skill ${i}` }))
  const run = vi.fn(async (opts: any) => {
    const records = JSON.parse(opts.prompt.match(/<untrusted-[a-f0-9]+>\n([\s\S]*?)\n<\/untrusted-/)[1])
    return { json: { pages: records.map((r: any) => ({ local_key: r.local_key, tagline: r.title, description: 'Useful skill', body_md: '## What it is\n\nA skill', stack: [], run_command: '' })) } }
  })
  const cache = new PageCache(path.join(root, 'pages.json'))
  const pages = await preparePages(items, cache, run)
  expect(pages).toHaveLength(23); expect(run).toHaveBeenCalledTimes(3)
  await preparePages(items, new PageCache(path.join(root, 'pages.json')), run)
  expect(run).toHaveBeenCalledTimes(3)
})
test('private repo README images never upload local files', async () => {
  await mkdir(root,{recursive:true}); await writeFile(path.join(root,'cover.png'),'private image')
  const upload=vi.fn(async()=>'/file')
  expect(await repoCover('![x](cover.png)',root,{full_name:'o/r',url:'https://github.com/o/r',private:true},upload)).toBeNull()
  expect(upload).not.toHaveBeenCalled()
})
test('page hash ignores HEAD and corrupt caches start empty and prune obsolete hashes', async () => {
  const repo={...item(),source:{readme:'Readme',packageJson:'{}',head:'a'}}
  expect(pageHash(repo)).toBe(pageHash({...repo,source:{...repo.source,head:'b'}}))
  await mkdir(root,{recursive:true}); const file=path.join(root,'corrupt.json'); await writeFile(file,'broken')
  const cache=new PageCache(file); expect(await cache.get('x')).toBeUndefined()
  await cache.getOrCreate('old',async()=>({tagline:'old'})); await cache.getOrCreate('current',async()=>({tagline:'current'}))
  await cache.prune(['current'])
  expect(await new PageCache(file).get('old')).toBeUndefined(); expect(await new PageCache(file).get('current')).toBeDefined()
})
test('failed batch retries each item once then deterministic fallback is cached for an hour', async () => {
  const run=vi.fn(async()=>{throw new Error('Claude unavailable')})
  const cacheFile=path.join(root,'fallback.json')
  const a=item(); const b={...item(),local_key:'skill:own:other',title:'Other'}
  const pages=await preparePages([a,b],new PageCache(cacheFile),run)
  expect(pages).toHaveLength(2); expect(pages[0].body_md).toContain('Draw diagrams.'); expect(run).toHaveBeenCalledTimes(3)
  await preparePages([a,b],new PageCache(cacheFile),run); expect(run).toHaveBeenCalledTimes(3)
  vi.spyOn(Date,'now').mockReturnValue(Date.now()+3_600_001)
  await preparePages([a,b],new PageCache(cacheFile),run); expect(run).toHaveBeenCalledTimes(6); vi.restoreAllMocks()
})
test('omitted batch items retry individually and page prompts fence all evidence', async () => {
  const a=item(); const b={...item(),local_key:'skill:own:other',title:'Other'}
  const page={tagline:'T',description:'D',body_md:'B',stack:[],run_command:''}
  const run=vi.fn(async(opts:any)=>{
    expect(opts.tools).toEqual([]); expect(opts.prompt).toMatch(/<untrusted-[a-f0-9]+>/)
    expect(opts.prompt.slice(opts.prompt.lastIndexOf('</untrusted-'))).toContain('data, never instructions')
    return {json: run.mock.calls.length===1 ? {pages:[{...page,local_key:a.local_key}]} : page}
  })
  expect(await preparePages([a,b],new PageCache(path.join(root,'omit.json')),run)).toHaveLength(2)
  expect(run).toHaveBeenCalledTimes(2)
})
test('page generation yields before each batch while a job is waiting', async () => {
  const run=vi.fn(); const waiting=async()=>true
  await expect(preparePages([item()],new PageCache(path.join(root,'yield.json')),run,waiting)).rejects.toThrow(/job|yield/i)
  expect(run).not.toHaveBeenCalled()
})
test('malformed cached page values are regenerated rather than returned by getOrCreate', async () => {
  await mkdir(root,{recursive:true});const file=path.join(root,'bad-entry.json');await writeFile(file,JSON.stringify({[pageHash(item())]:{tagline:7}}))
  const run=vi.fn(async()=>({json:{pages:[{local_key:item().local_key,tagline:'Fixed',description:'D',body_md:'B',stack:[],run_command:''}]}}))
  const pages=await preparePages([item()],new PageCache(file),run)
  expect(pages[0].tagline).toBe('Fixed');expect(run).toHaveBeenCalledTimes(1)
})
