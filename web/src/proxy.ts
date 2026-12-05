import { NextRequest, NextResponse } from 'next/server'
import { isLocalHost, localOnlyResponse, signInEnabled } from '@/lib/server/access'

export function proxy(req: NextRequest) {
  const path = req.nextUrl.pathname
  if (!signInEnabled()) {
    // Sign-in off: this computer only, and no sign-in pages
    if (!isLocalHost(req.headers.get('host'))) return localOnlyResponse()
    if (path === '/login' || path === '/enroll') return NextResponse.redirect(new URL('/', req.url))
    return NextResponse.next()
  }
  if (path === '/login' || path === '/enroll' || path === '/manifest.webmanifest' || ['/icons/', '/seed/', '/_next/', '/api/'].some(p => path.startsWith(p)) || req.cookies.has('vault_session')) return NextResponse.next()
  const url = new URL('/login', req.url)
  url.searchParams.set('next', path + req.nextUrl.search)
  return NextResponse.redirect(url)
}
export const config = { matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'] }
