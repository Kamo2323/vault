import { execFile, type ChildProcess } from 'node:child_process'

export function childEnv(): NodeJS.ProcessEnv {
  const env = { ...process.env }
  for (const key of Object.keys(env)) if (key.toUpperCase() === 'VAULT_HELPER_TOKEN') delete env[key]
  return env
}
/** On macOS/Linux a child we may kill starts its own process group, so killTree reaches its children too. */
export function groupOptions(platform: NodeJS.Platform = process.platform): { detached: boolean } {
  return { detached: platform !== 'win32' }
}
export function killTree(child: ChildProcess, platform: NodeJS.Platform = process.platform): void {
  if (!child.pid) { child.kill('SIGKILL'); return }
  if (platform === 'win32') { execFile('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true, env: childEnv() }, () => {}); return }
  // A negative pid signals the whole group started with detached: true.
  try { process.kill(-child.pid, 'SIGKILL') } catch { child.kill('SIGKILL') }
}
