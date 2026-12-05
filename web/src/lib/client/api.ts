// Small fetch helpers for client components. Every vault API answers JSON and
// errors as { error }.

export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
    /** True when this 401 came from a protected endpoint and the page is heading to /login. */
    public sessionEnded = false,
  ) {
    super(message)
  }
}

/** The public sign-in flows answer errors themselves (a 401 there is a normal "wrong passkey"). */
function isPublicAuthPath(path: string) {
  return path.startsWith('/api/auth/')
}

let leaving = false

/** Sends him to /login, remembering where he was. Only once per page life. */
export function redirectToLogin() {
  if (typeof window === 'undefined' || leaving) return
  if (window.location.pathname === '/login' || window.location.pathname === '/enroll') return
  leaving = true
  const here = window.location.pathname + window.location.search + window.location.hash
  window.location.assign(`/login?next=${encodeURIComponent(here)}`)
}

/** True when the session ended: callers should stop polling (the page is already leaving). */
export function isSessionEnded(e: unknown): boolean {
  return e instanceof ApiError && e.status === 401 && e.sessionEnded
}

export async function api<T>(path: string, init: RequestInit & { json?: unknown } = {}): Promise<T> {
  const { json, headers, ...rest } = init
  const res = await fetch(path, {
    ...rest,
    headers: { ...(json !== undefined ? { 'content-type': 'application/json' } : {}), ...headers },
    body: json !== undefined ? JSON.stringify(json) : rest.body,
    cache: 'no-store',
    credentials: 'same-origin',
  })
  let data: unknown = null
  try {
    data = await res.json()
  } catch {
    data = null
  }
  if (!res.ok) {
    const message =
      data && typeof data === 'object' && 'error' in data && typeof (data as { error: unknown }).error === 'string'
        ? (data as { error: string }).error
        : `Something went wrong (${res.status}).`
    if (res.status === 401 && !isPublicAuthPath(path)) {
      redirectToLogin()
      throw new ApiError('Your session ended. Sign in again.', 401, true)
    }
    throw new ApiError(message, res.status)
  }
  return data as T
}

/** Copies text, falling back to a hidden textarea where the async clipboard is unavailable. */
export async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text)
      return true
    }
  } catch {
    // fall through
  }
  try {
    const area = document.createElement('textarea')
    area.value = text
    area.setAttribute('readonly', '')
    area.style.position = 'fixed'
    area.style.opacity = '0'
    document.body.appendChild(area)
    area.select()
    const ok = document.execCommand('copy')
    area.remove()
    return ok
  } catch {
    return false
  }
}
