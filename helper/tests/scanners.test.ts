import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { mkdir, writeFile, rm } from 'node:fs/promises'
import path from 'node:path'
import { scanSkills } from '../src/scan/skills'
import { scanRepos } from '../src/scan/repos'
import { scanMcp } from '../src/scan/mcp'
import { plugins, read, dirs } from '../src/scan/common'
import { frontmatter } from '../src/scan/frontmatter'

const root = path.resolve('tests/.tmp/scanners')
async function file(name: string, contents: string) {
  const dest = path.join(root, name); await mkdir(path.dirname(dest), { recursive: true }); await writeFile(dest, contents)
}
beforeEach(async () => { await mkdir(root, { recursive: true }) })
afterEach(async () => { await rm(root, { recursive: true, force: true }) })

test('skills include personal, nested synced, plugin groups, and dedupe installs', async () => {
  await file('skills/draw/SKILL.md', '---\nname: Drawing\ndescription: Draw diagrams. Use when diagrams are requested.\n---\n# Draw')
  await file('skills/synced/team/ship/SKILL.md', '---\nname: Ship\ndescription: Ship carefully.\n---\n')
  await file('skills/empty/README.md', 'not a skill')
  await file('plugin/skills/review/SKILL.md', '---\nname: Review\ndescription: Review code.\n---\n')
  const install = { installPath: path.join(root, 'plugin') }
  await file('installed.json', JSON.stringify({ plugins: { 'tools@market': [install, install] } }))
  await file('known_marketplaces.json', JSON.stringify({ market: { source: { source: 'github', repo: 'owner/tools' } } }))
  const items = await scanSkills({ skillsDir: path.join(root, 'skills'), pluginsFile: path.join(root, 'installed.json') })
  expect(items.map(x => [x.local_key, x.meta.group])).toEqual([
    ['skill:own:drawing', 'Your skills'], ['skill:own:ship', 'Your skills (synced)'], ['skill:plugin:tools@market:review', 'tools'],
  ])
  expect(items[0].match_keys).toContain('skill:drawing')
  expect(items[2].match_keys).toContain('github:owner/tools')
})
test('invalid MCP JSON is empty with a safe warning', async () => {
  await file('claude.json', '{"mcpServers": {"secret-server": {"env": "fixture-env-secret"}, bad }}')
  const warn = vi.spyOn(console,'warn').mockImplementation(() => {})
  expect(await scanMcp({ configFile: path.join(root, 'claude.json'), pluginsFile: path.join(root, 'none.json') })).toEqual([])
  expect(warn).toHaveBeenCalled(); expect(JSON.stringify(warn.mock.calls)).not.toContain('fixture-env-secret'); warn.mockRestore()
})

test('repo scanner merges local SSH remote with GitHub inventory without recursion', async () => {
  await file('repos/project/.git/HEAD', 'fixture')
  await file('repos/project/README.md', '# Project')
  await file('repos/project/package.json', JSON.stringify({ name: 'project', scripts: { dev: 'vite' }, dependencies: { react: '1' } }))
  await file('repos/project/index.ts', 'export {}')
  await file('repos/nested/hidden/.git/HEAD', 'fixture')
  const items = await scanRepos({ roots: [path.join(root, 'repos')], gh: async () => 'ready', cacheFile: path.join(root,'readmes.json'), exec: async (bin, args) => {
    if (bin === 'gh' && args[0] === 'api') return JSON.stringify({ content: Buffer.from('# Remote README').toString('base64') })
    if (bin === 'gh') return JSON.stringify([
      { name: 'Project', url: 'https://github.com/Owner/Project', isPrivate: true, primaryLanguage: { name: 'TypeScript' } },
      { name: 'Other', url: 'https://github.com/Owner/Other', description: 'Remote only' },
    ])
    if (args.includes('get-url')) return 'git@github.com:Owner/Project.git\n'
    if (args.includes('--format=%cI')) return '2026-11-13T01:00:00Z'
    return 'abc123'
  } })
  expect(items).toHaveLength(2)
  expect(items[0]).toMatchObject({ local_key: 'repo:owner/project', meta: { local_path: path.join(root, 'repos/project'), run_command: 'npm run dev', github: { private: true } } })
  expect(items[0].meta.stack).toContain('TypeScript')
  expect(items[1].meta.local_path).toBeUndefined()
  expect(items[1].source?.readme).toBe('# Remote README')
})
test('malformed frontmatter falls back to literal descriptions and does not hide other skills', async () => {
  expect(frontmatter('---\nname: Bad\ndescription: Use when: x\n---\nBody')).toMatchObject({name:'Bad',description:'Use when: x',body:'Body'})
  await file('skills/bad/SKILL.md','---\ndescription: Use when: x\n---\nBad')
  await file('skills/good/SKILL.md','# Good')
  expect(await scanSkills({skillsDir:path.join(root,'skills'),pluginsFile:path.join(root,'missing')})).toHaveLength(2)
})
test('unreadable files and folders skip with warnings rather than aborting', async () => {
  const warn = vi.spyOn(console,'warn').mockImplementation(() => {})
  await file('not-a-folder','file')
  expect(await dirs(path.join(root,'not-a-folder'))).toEqual([])
  expect(await read(root)).toBe(''); expect(warn).toHaveBeenCalled(); warn.mockRestore()
})
test('plugins skip disabled entries, dedupe by full name at marketplace and tolerate corrupt catalogs', async () => {
  await file('claude/settings.json',JSON.stringify({enabledPlugins:{'disabled@a':false}}))
  await file('claude/plugins/installed_plugins.json',JSON.stringify({plugins:{'tools@a':[{installPath:'a'},{installPath:'duplicate'}],'tools@b':[{installPath:'b'}],'disabled@a':[{installPath:'disabled'}]}}))
  await file('claude/plugins/known_marketplaces.json','{broken')
  expect((await plugins(path.join(root,'claude/plugins/installed_plugins.json'))).map(p=>p.installPath)).toEqual(['a','b'])
  await file('claude/plugins/installed_plugins.json','{broken')
  expect(await plugins(path.join(root,'claude/plugins/installed_plugins.json'))).toEqual([])
})
test('user MCP config uses only mcpServers plus per-project mcpServers', async () => {
  await file('claude.json',JSON.stringify({accidental:{command:'node'},projects:{'C:/work':{mcpServers:{project:{command:'node',args:['SECRET']}}}},mcpServers:{user:{command:'node'}}}))
  const items = await scanMcp({configFile:path.join(root,'claude.json'),pluginsFile:path.join(root,'none')})
  expect(items.map(i=>i.title).sort()).toEqual(['project','user']); expect(JSON.stringify(items)).not.toContain('SECRET')
})
test('GitHub-only READMEs are cached by updatedAt and refetched on change', async () => {
  let updatedAt='a'
  const run = vi.fn(async (_bin:string,args:string[]) => args[0]==='repo' ? JSON.stringify([{name:'Repo',url:'https://github.com/o/r',updatedAt}]) : JSON.stringify({content:Buffer.from('Readme').toString('base64')}))
  const opts={roots:[path.join(root,'empty')],gh:async()=>'ready' as const,exec:run,cacheFile:path.join(root,'readmes.json')}
  await scanRepos(opts); await scanRepos(opts)
  expect(run.mock.calls.filter(([,args])=>args[0]==='api')).toHaveLength(1)
  updatedAt='b'; await scanRepos(opts)
  expect(run.mock.calls.filter(([,args])=>args[0]==='api')).toHaveLength(2)
})

test('MCP scanner emits safe metadata and never copies config secrets', async () => {
  await file('claude.json', JSON.stringify({ mcpServers: {
    memory: { command: 'npx', args: ['-y', '@example/memory', '--token', 'fixture-arg-secret'], env: { API_KEY: 'fixture-env-secret' } },
    remote: { type: 'http', url: 'https://fixture-url-secret.example', headers: { Authorization: 'fixture-header-secret' } },
  } }))
  await file('plugin/.mcp.json', JSON.stringify({ servers: { ignored: {} }, mcpServers: { search: { command: 'node', args: ['fixture-script-secret'] } } }))
  await file('installed.json', JSON.stringify({ plugins: { 'tools@market': [{ installPath: path.join(root, 'plugin') }] } }))
  const items = await scanMcp({ configFile: path.join(root, 'claude.json'), pluginsFile: path.join(root, 'installed.json') })
  expect(items).toHaveLength(3)
  expect(items[0].match_keys).toContain('npm:@example/memory')
  expect(items[1].tagline).toContain('http')
  expect(JSON.stringify(items)).not.toMatch(/fixture-(arg|env|url|header|script)-secret|"args"|"headers"|"env"/)
})

test('without a logged-in gh the scan keeps local repositories and skips the GitHub list', async () => {
  await file('repos/local/.git/HEAD', 'fixture')
  const run = vi.fn(async (bin: string) => { if (bin === 'gh') throw new Error('gh must not run'); return '' })
  const items = await scanRepos({ roots: [path.join(root, 'repos')], gh: async () => 'logged-out', exec: run, cacheFile: path.join(root, 'readmes.json') })
  expect(items.map(i => i.title)).toEqual(['local'])
  expect(run.mock.calls.some(([bin]) => bin === 'gh')).toBe(false)
})
test('repository roots: REPO_ROOTS wins, otherwise existing home folders, one per real folder', async () => {
  const { defaultRepoRoots } = await import('../src/config')
  expect(defaultRepoRoots('darwin', '/Users/ana', () => null, { REPO_ROOTS: ['/a', '/b'].join(path.delimiter) })).toEqual(['/a', '/b'])
  const real: Record<string, string> = { '/Users/ana/Code': '/Users/ana/Code', '/Users/ana/code': '/Users/ana/Code', '/Users/ana/Documents/GitHub': '/Users/ana/Documents/GitHub' }
  expect(defaultRepoRoots('darwin', '/Users/ana', p => real[p] ?? null, {})).toEqual(['/Users/ana/Code', '/Users/ana/Documents/GitHub'])
  expect(defaultRepoRoots('win32', 'C:\\Users\\ana', p => p, { USERPROFILE: 'C:\\Users\\ana' })).toEqual(['C:\\', 'C:\\Users\\ana\\source\\repos', 'C:\\Users\\ana\\Code'])
})
