import { settings } from './config'
import type { Upload } from './pages/covers'
import { MAX_BODY, uploadImage } from './limits'
export class VaultApi {
  constructor(private url = settings.url, private token = settings.token) {}
  private async request<T>(route: string, init: RequestInit): Promise<T> {
    if (!this.token) throw new Error('Set VAULT_HELPER_TOKEN in helper/.env first.')
    const response = await fetch(`${this.url.replace(/\/$/, '')}/api/helper${route}`, { ...init, headers: { ...init.headers, Authorization: `Bearer ${this.token}` }, signal: AbortSignal.any([AbortSignal.timeout(65_000),...(init.signal?[init.signal]:[])]), redirect: 'error' })
    if (response.status === 401 || response.status === 403) throw new Error('The vault rejected the helper token. Check helper/.env.')
    if (!response.ok) throw new Error(`Vault request failed (${response.status}) for ${route.split('?')[0]}.`)
    return response.json() as Promise<T>
  }
  get<T>(route: string,signal?: AbortSignal): Promise<T> { return this.request(route, { method: 'GET',signal }) }
  async post<T = any>(route: string, body?: unknown,signal?: AbortSignal): Promise<T> {
    const serialized = body === undefined ? undefined : JSON.stringify(body)
    if (serialized && Buffer.byteLength(serialized) >= MAX_BODY) throw new Error('This request exceeds the 4 MB vault limit.')
    return this.request(route, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: serialized,signal })
  }
  upload: Upload = async (bytes, name, contentType,signal) => {
    const reduced = await uploadImage(bytes, name, contentType)
    bytes = reduced.bytes; name = reduced.name; contentType = reduced.contentType
    const result = await this.request<{ url: string }>(`/upload?${new URLSearchParams({ name, contentType })}`, { method: 'POST', headers: { 'Content-Type': contentType }, body: Buffer.from(bytes),signal })
    return new URL(result.url, this.url).href
  }
}
