import { NextRequest } from 'next/server';
import { describe, expect, it } from 'vitest';
import { REQUEST_PATHNAME_HEADER } from '@/auth/auth.types';
import { config, proxy } from './proxy';

function requestFor(path: string, cookie?: string): NextRequest {
  return new NextRequest(new URL(path, 'http://localhost:3100'), {
    headers: cookie ? { cookie } : undefined,
  });
}

describe('proxy', () => {
  it('redirects protected routes without a session cookie', () => {
    const response = proxy(requestFor('/admin'));

    expect(response.status).toBe(307);
    expect(response.headers.get('location')).toBe(
      'http://localhost:3100/login?reason=session_expired',
    );
  });

  it('redirects members routes without a session cookie', () => {
    const response = proxy(requestFor('/members'));

    expect(response.status).toBe(307);
    expect(response.headers.get('location')).toBe(
      'http://localhost:3100/login?reason=session_expired',
    );
  });

  it('redirects accounting routes without a session cookie', () => {
    const response = proxy(requestFor('/accounting/journals'));

    expect(response.status).toBe(307);
    expect(response.headers.get('location')).toBe(
      'http://localhost:3100/login?reason=session_expired',
    );
  });

  it('redirects platform-admin routes without a session cookie', () => {
    const response = proxy(requestFor('/platform-admin/tenants'));

    expect(response.status).toBe(307);
    expect(response.headers.get('location')).toBe(
      'http://localhost:3100/login?reason=session_expired',
    );
  });

  it.each(['/home', '/start'])('redirects %s without a session cookie', (path) => {
    expect(proxy(requestFor(path)).headers.get('location')).toBe(
      'http://localhost:3100/login?reason=session_expired',
    );
  });

  it('lets login render even when an unvalidated session cookie is present', () => {
    const response = proxy(requestFor('/login', 'finaxis.session_token=stale'));

    expect(response.status).toBe(200);
    expect(response.headers.get('location')).toBeNull();
  });

  it('forwards the requested pathname on a protected route so it can be restored after context selection', () => {
    const response = proxy(
      requestFor('/platform-admin/tenants?status=ACTIVE', 'finaxis.session_token=valid'),
    );

    expect(response.headers.get('location')).toBeNull();
    expect(response.headers.get('x-middleware-request-' + REQUEST_PATHNAME_HEADER)).toBe(
      '/platform-admin/tenants',
    );
  });

  it('does not match login requests', () => {
    expect(config.matcher).toEqual([
      '/home/:path*',
      '/start/:path*',
      '/admin/:path*',
      '/accounting/:path*',
      '/members/:path*',
      '/shares/:path*',
      '/deposits/:path*',
      '/loans/:path*',
      '/payments/:path*',
      '/platform-admin/:path*',
      '/profile/:path*',
    ]);
  });
});
