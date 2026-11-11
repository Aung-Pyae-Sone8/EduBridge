import { NextRequest, NextResponse } from 'next/server';
import { accessCookie, refreshCookie } from '@/lib/backend-policy';

export function proxy(request: NextRequest) {
  if (request.cookies.has(accessCookie) || request.cookies.has(refreshCookie)) {
    return NextResponse.next();
  }
  const login = new URL('/login', request.url);
  login.searchParams.set(
    'next',
    request.nextUrl.pathname + request.nextUrl.search,
  );
  return NextResponse.redirect(login);
}

export const config = {
  matcher: ['/student/:path*', '/instructor/:path*', '/admin/:path*'],
};
