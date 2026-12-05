import { afterEach, expect, test, vi } from 'vitest'
import { mkdir, readdir, rm, symlink, utimes, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { pruneWorkDirs } from '../src/work'
import { startLoop } from '../src/loop'
import type { VaultApi } from '../src/api'

const root = path.resolve('tests/.tmp/work-cleanup')
const day = 24 * 60 * 60 * 1000
afterEach(async () => { await rm(root, { recursive: true, force: true }) })
async function directory(name: string, time: number) {
  const dir = path.join(root, name)
  await mkdir(dir, { recursive: true }); await writeFile(path.join(dir, 'original.jpg'), 'fixture')
  await utimes(dir, new Date(time), new Date(time))
  return dir
}

test('prunes only job directories older than three days, preserving recent work and files', async () => {
  const now = Math.floor(Date.now() / 1000) * 1000
  await directory('.work/expired', now - 4 * day)
  await directory('.work/recent', now - day)
  await directory('.work/boundary', now - 3 * day)
  const loose = path.join(root, '.work/keep.txt'); await writeFile(loose, 'keep'); await utimes(loose, new Date(0), new Date(0))
  await pruneWorkDirs(path.join(root, '.work'), now)
  expect((await readdir(path.join(root, '.work'))).sort()).toEqual(['boundary', 'keep.txt', 'recent'])
})

test('does not follow junctions or remove data outside the work root', async () => {
  const outside = await directory('outside', Date.now() - 4 * day)
  const work = path.join(root, '.work'); await mkdir(work)
  await symlink(outside, path.join(work, 'linked-job'), 'junction')
  await pruneWorkDirs(work)
  expect(await readdir(outside)).toEqual(['original.jpg'])
  expect(await readdir(work)).toEqual(['linked-job'])
})

test('handles a missing work root', async () => {
  await expect(pruneWorkDirs(path.join(root, 'missing'))).resolves.toBeUndefined()
})

test('prunes stale work at helper startup before contacting the vault', async () => {
  const dir = await directory('.work/expired', Date.now() - 4 * day)
  const controller = new AbortController()
  const post = vi.fn(async () => {
    expect(await readdir(path.dirname(dir))).toEqual([])
    controller.abort()
    return {}
  })
  await startLoop({ post } as unknown as VaultApi, controller.signal, { workDir: path.dirname(dir) })
  expect(post).toHaveBeenCalledTimes(1)
})
