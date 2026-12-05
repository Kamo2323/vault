/**
 * Where to go after signing in. Only same-origin paths: anything with a
 * backslash or control character is refused (browsers read `/\example.com` as
 * `//example.com`), and the rest must still resolve to `origin`.
 */
export function safeNext(next: string | null | undefined, origin: string): string {
  if (!next || !next.startsWith('/') || next.startsWith('//') || /[\\\x00-\x1f\x7f]/.test(next)) return '/'
  try {
    const url = new URL(next, origin)
    if (url.origin !== origin) return '/'
    return url.pathname + url.search + url.hash
  } catch {
    return '/'
  }
}
