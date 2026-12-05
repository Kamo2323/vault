import { expect, test, vi } from 'vitest'
import { EventEmitter } from 'node:events'
import { childEnv, groupOptions, killTree } from '../src/process'
import { exec } from '../src/scan/common'
import { installShutdown } from '../src/shutdown'
import * as cp from 'node:child_process'
import { PassThrough } from 'node:stream'
import { runClaude } from '../src/claude/run'
import { rm } from 'node:fs/promises'
import path from 'node:path'
vi.mock('node:child_process', async original => ({ ...await original<typeof import('node:child_process')>() }))
test('every generic git/gh child gets an environment without the helper key', async () => {
  process.env.VAULT_HELPER_TOKEN = 'fixture-secret'
  expect(childEnv().VAULT_HELPER_TOKEN).toBeUndefined()
  expect(await exec(process.execPath, ['-e','console.log("VAULT_HELPER_TOKEN" in process.env)'])).toBe('false\n')
})
test('second Ctrl-C exits immediately', () => {
  const events = new EventEmitter(); const controller = new AbortController(); const exit = vi.fn()
  installShutdown(events,controller,exit)
  events.emit('SIGINT'); expect(controller.signal.aborted).toBe(true); expect(exit).not.toHaveBeenCalled()
  events.emit('SIGINT'); expect(exit).toHaveBeenCalledWith(130)
})
test.each(['darwin','linux'] as const)('on %s a killable child gets its own process group and the whole group is killed', platform => {
  expect(groupOptions(platform)).toEqual({ detached: true })
  const child = { pid: 4242, kill: vi.fn() } as any
  const kill = vi.spyOn(process,'kill').mockImplementation(() => true)
  killTree(child, platform)
  expect(kill).toHaveBeenCalledWith(-4242,'SIGKILL'); expect(child.kill).not.toHaveBeenCalled()
  // A child that already left its group falls back to killing the direct child.
  kill.mockImplementation(() => { throw Object.assign(new Error('ESRCH'),{code:'ESRCH'}) })
  killTree(child, platform); expect(child.kill).toHaveBeenCalledWith('SIGKILL')
  vi.restoreAllMocks()
})
test('on Windows the tree is killed with taskkill and children stay attached', () => {
  expect(groupOptions('win32')).toEqual({ detached: false })
  const exec = vi.spyOn(cp,'execFile').mockImplementation((...args: any[]) => { expect(args[0]).toBe('taskkill'); expect(args[1]).toEqual(['/pid','12345','/T','/F']); return {} as any })
  killTree({ pid: 12345, kill: vi.fn() } as any, 'win32')
  expect(exec).toHaveBeenCalled(); vi.restoreAllMocks()
})
test.skipIf(process.platform==='win32')('a real process group dies with its grandchild', async () => {
  const child = cp.spawn(process.execPath, ['-e', "require('child_process').spawn(process.execPath,['-e','setInterval(()=>{},1000);console.log(process.pid)'],{stdio:['ignore','inherit','ignore']});setInterval(()=>{},1000)"], { ...groupOptions(), stdio: ['ignore','pipe','ignore'] })
  const grandchild = Number(await new Promise<string>(resolve => child.stdout!.once('data', d => resolve(String(d).trim()))))
  const closed = new Promise(resolve => child.once('close', resolve))
  killTree(child); await closed
  await vi.waitFor(() => expect(() => process.kill(grandchild, 0)).toThrow(), { timeout: 2000 })
})
test('Claude abort rejects even if taskkill never produces a child close event', async () => {
  const child=Object.assign(new EventEmitter(),{pid:12346,stdin:new PassThrough(),stdout:new PassThrough(),stderr:new PassThrough(),kill:vi.fn()})
  vi.spyOn(cp,'spawn').mockReturnValue(child as any);vi.spyOn(cp,'execFile').mockReturnValue({} as any)
  const controller=new AbortController();const dir=path.resolve('tests/.tmp/claude-abort')
  const pending=runClaude({prompt:'test',cwd:dir,tools:[],signal:controller.signal},{bin:'fixture',dataDir:dir})
  await vi.waitFor(()=>expect(cp.spawn).toHaveBeenCalled());controller.abort()
  await expect(pending).rejects.toThrow(/timed out/)
  vi.restoreAllMocks();await rm(dir,{recursive:true,force:true})
},1000)
