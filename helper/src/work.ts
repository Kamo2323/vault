import { lstat, readdir, realpath, rm } from 'node:fs/promises'
import path from 'node:path'

const MAX_AGE = 3 * 24 * 60 * 60 * 1000

/** Remove expired job scratch folders only; never follow a symlink or junction. */
export async function pruneWorkDirs(root: string, now = Date.now()): Promise<void> {
  const absolute = path.resolve(root)
  try {
    const stat = await lstat(absolute)
    if (!stat.isDirectory() || stat.isSymbolicLink()) return
  } catch (error) { if ((error as NodeJS.ErrnoException).code === 'ENOENT') return; throw error }
  const resolvedRoot = await realpath(absolute)
  for (const entry of await readdir(resolvedRoot, { withFileTypes: true })) {
    if (!entry.isDirectory() || entry.isSymbolicLink()) continue
    const target = path.resolve(resolvedRoot, entry.name)
    if (path.dirname(target) !== resolvedRoot) continue
    try {
      const stat = await lstat(target)
      if (!stat.isDirectory() || stat.isSymbolicLink() || stat.mtimeMs >= now - MAX_AGE) continue
      // Verify the resolved deletion target is still directly inside the work root.
      if (path.dirname(await realpath(target)) !== resolvedRoot) continue
      await rm(target, { recursive: true, force: true })
    } catch { console.warn('Could not remove an old job work folder.') }
  }
}
