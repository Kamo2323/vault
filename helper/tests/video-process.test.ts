import { EventEmitter } from 'node:events'
import { PassThrough } from 'node:stream'
import { spawn } from 'node:child_process'
import { afterEach, expect, test, vi } from 'vitest'
import { videoMetadata } from '../src/jobs/video'

vi.mock('node:child_process', async importOriginal => ({ ...await importOriginal<typeof import('node:child_process')>(), spawn: vi.fn() }))
afterEach(() => { vi.unstubAllEnvs(); vi.clearAllMocks() })

test('starts the isolated metadata bridge in UTF-8 mode without the vault token', async () => {
  vi.stubEnv('VAULT_HELPER_TOKEN', 'must-not-reach-python')
  const child = Object.assign(new EventEmitter(), { stdin: new PassThrough(), stdout: new PassThrough(), stderr: new PassThrough() })
  vi.mocked(spawn).mockImplementationOnce((() => {
    setImmediate(() => { child.stdout.write(JSON.stringify({ result: { title: 'Caf\u00e9' } }) + '\n'); child.emit('close', 0) })
    return child
  }) as any)
  expect(await videoMetadata('https://example.com/launch', { guard: async url => new URL(url) })).toEqual({ title: 'Caf\u00e9' })
  const [, args, options] = vi.mocked(spawn).mock.calls[0] as unknown as [string, string[], { env: NodeJS.ProcessEnv }]
  expect(options.env.PYTHONUTF8).toBe('1')
  // -I ignores PYTHON* environment variables, so the command-line flag is required too.
  expect(args.slice(0,3)).toEqual(['-I', '-X', 'utf8'])
  expect(options.env.VAULT_HELPER_TOKEN).toBeUndefined()
})
