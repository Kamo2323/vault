import path from 'node:path'
import { createHash } from 'node:crypto'
import { readJson } from '../scan/common'
import { mkdir, readFile, realpath, rename, writeFile } from 'node:fs/promises'
import type { ItemMeta } from '../contracts'
export type Upload = (bytes: Uint8Array, name: string, contentType: string,signal?: AbortSignal) => Promise<string>
export function imageType(file: string): string { return ({ '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.gif': 'image/gif', '.svg': 'image/svg+xml' } as Record<string,string>)[path.extname(file).toLowerCase()] ?? 'application/octet-stream' }
export async function repoCover(readme: string, folder: string | undefined, github: ItemMeta['github'], upload: Upload): Promise<string | null> {
  const image = readme.match(/!\[[^\]]*\]\(\s*<?([^\s)>]+)>?(?:\s+[^)]*)?\)/)?.[1] ?? readme.match(/<img[^>]+src=["']([^"']+)["']/i)?.[1]
  if (image && /^https?:\/\//i.test(image)) return image
  if (image && folder && !github?.private) {
    const target = path.resolve(folder, image)
    // README content cannot upload files outside its repository.
    if (target.startsWith(path.resolve(folder) + path.sep) && imageType(target).startsWith('image/')) {
      try {
        const resolved = await realpath(target); const base = await realpath(folder)
        if (resolved.startsWith(base + path.sep)) return await upload(await readFile(resolved), path.basename(target), imageType(target))
      } catch { /* Fall back to the repo cover. */ }
    }
  }
  return github && !github.private ? `https://opengraph.githubassets.com/1/${github.full_name}` : null
}

// Sync runs every 10 minutes, and each upload makes a new Blob file. Upload a given image once
// and reuse its URL afterwards. The cache file maps a hash of the type and bytes to the URL.
export function cachedUpload(upload: Upload, cacheFile: string): Upload {
  let urls: Promise<Record<string, unknown>> | undefined
  let saving: Promise<unknown> = Promise.resolve()
  return async (bytes, name, contentType, signal) => {
    const map = await (urls ??= readJson(cacheFile))
    const key = createHash('sha256').update(contentType).update('\0').update(bytes).digest('hex')
    const known = map[key]
    if (typeof known === 'string' && known) return known
    const url = await upload(bytes, name, contentType, signal)
    map[key] = url
    saving = saving.catch(() => {}).then(async () => {
      await mkdir(path.dirname(cacheFile), { recursive: true })
      await writeFile(`${cacheFile}.tmp`, JSON.stringify(map, null, 2)); await rename(`${cacheFile}.tmp`, cacheFile)
    })
    await saving
    return url
  }
}
