import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SessionUser } from '@/api/contract';
import { API } from '@/api/routes';
import { createAuthPort } from '../../auth/port';
import { createTestAuthPort } from '../../auth/testAuth';
import { readEnv } from '../../env';
import { call, createTestApp } from '../../test/client';
import type { TestApp } from '../../test/client';
import { createApp, missingRoutes, registerRoutes, registeredRoutes } from '../app';
import { checkContentType } from '../guards';
import { errorResponse } from '../respond';

const alice: SessionUser = { id: 'u1', name: 'Đức', email: 'a@b.test' };
const SIGN_IN = '/api/test/sign-in';

let t: TestApp;
beforeEach(async () => {
  t = await createTestApp();
});

describe('me', () => {
  it('me trả 401 khi chưa đăng nhập', async () => {
    const res = await call(t.app, 'GET', '/api/me');
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: 'unauthorized' });
  });

  it('me trả đúng người đã đăng nhập', async () => {
    const res = await call(t.app, 'GET', '/api/me', { user: alice });
    expect(await res.json()).toEqual({ user: alice });
  });

  it('forwards refreshed-session cookies from the auth port', async () => {
    const auth = {
      getUser: () => Promise.resolve({ user: alice, setCookies: ['a=b'] }),
      handle: () => Promise.resolve(new Response(null, { status: 404 })),
    };
    const res = await call(createApp({ ...t.deps, auth }), 'GET', '/api/me');
    expect(res.status).toBe(200);
    expect(res.headers.get('set-cookie')).toBe('a=b');
  });

  it('a malformed test cookie is treated as signed out', async () => {
    const res = await call(t.app, 'GET', '/api/me', { headers: { cookie: 'flagt_test_user=%E0' } });
    expect(res.status).toBe(401);
  });
});

describe('request guards', () => {
  it('unknown route returns 404 not-found', async () => {
    const res = await call(t.app, 'GET', '/api/nope');
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: 'not-found' });
  });

  it('POST without a JSON content type returns 415', async () => {
    const res = await call(t.app, 'POST', SIGN_IN, { headers: { 'content-type': 'text/plain' } });
    expect(res.status).toBe(415);
    expect(await res.json()).toMatchObject({ error: 'unsupported-media-type' });
  });

  it.each(['PUT', 'PATCH', 'DELETE'])('%s must be JSON too (CSRF guard)', (method) => {
    const request = (type: string) =>
      new Request('http://localhost/api/x', { method, headers: { 'content-type': type } });
    expect(checkContentType(request('text/plain'))?.status).toBe(415);
    expect(checkContentType(request('application/json'))).toBeNull();
  });

  it('body over 2 MB returns 413, with or without content-length', async () => {
    const big = 'x'.repeat(2 * 1024 * 1024 + 1);
    const declared = await call(t.app, 'POST', SIGN_IN, { body: { name: big } });
    expect(declared.status).toBe(413);
    expect(await declared.json()).toMatchObject({ error: 'too-large' });
    const stream = new ReadableStream<Uint8Array>({
      start(c) {
        c.enqueue(new TextEncoder().encode(big));
        c.close();
      },
    });
    const res = await t.app(
      new Request(`http://localhost${SIGN_IN}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: stream,
        duplex: 'half',
      } as RequestInit),
    );
    expect(res.status).toBe(413);
  });

  it('a throwing handler returns 500 and resolves', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    // the route table is module state: put the real handler back so later tests see it
    const original = registeredRoutes().me;
    registerRoutes({ me: () => Promise.reject(new Error('boom')) });
    try {
      expect((await call(t.app, 'GET', '/api/me', { user: alice })).status).toBe(500);
      expect(spy).toHaveBeenCalled();
    } finally {
      registerRoutes({ me: original });
      spy.mockRestore();
    }
  });

  it('every API key has a handler, and createApp throws when one is missing', () => {
    expect(missingRoutes(registeredRoutes())).toEqual([]);
    expect(missingRoutes({})).toEqual(Object.keys(API));
    const original = registeredRoutes().me;
    registerRoutes({ me: undefined });
    try {
      expect(() => createApp(t.deps)).toThrow('API routes without a handler: me');
    } finally {
      registerRoutes({ me: original });
    }
  });

  it('errorResponse maps the app codes to their statuses', () => {
    const codes = ['taken', 'closed', 'stale', 'locked', 'tie', 'invalid', 'gone', 'conflict'] as const;
    expect(codes.map((c) => errorResponse(c).status)).toEqual([409, 409, 409, 409, 422, 422, 410, 409]);
  });
});

describe('test sign-in gate', () => {
  it('sign-out clears the test cookie', async () => {
    const res = await call(t.app, 'POST', '/api/auth/sign-out', { user: alice, body: {} });
    expect(res.status).toBe(200);
    expect(res.headers.get('set-cookie')).toContain('flagt_test_user=; Max-Age=0');
  });

  const base = {
    FLAGT_TEST_AUTH: '1',
    BETTER_AUTH_SECRET: 'x'.repeat(32),
    BETTER_AUTH_URL: 'http://localhost',
  };

  it('test sign-in tắt ở production', () => {
    expect(readEnv({ NODE_ENV: 'production', FLAGT_TEST_AUTH: '1' }).testAuth).toBe(false);
    expect(readEnv({ ...base, VERCEL_ENV: 'production' }).testAuth).toBe(false);
    expect(readEnv({ ...base, VERCEL_ENV: 'preview' }).testAuth).toBe(false);
    expect(readEnv({ ...base, NODE_ENV: 'test' }).testAuth).toBe(true);
    expect(() => createTestAuthPort(t.db, readEnv({ NODE_ENV: 'development' }))).toThrow();
  });

  it('in production the route is 404 and the test cookie is ignored', async () => {
    const env = readEnv({ ...base, NODE_ENV: 'production' });
    const app = createApp({ db: t.db, auth: createAuthPort(t.db, env), env, now: () => new Date() });
    await call(t.app, 'GET', '/api/me', { user: alice }); // creates the user row
    expect((await call(app, 'POST', SIGN_IN, { body: alice })).status).toBe(404);
    const me = await call(app, 'GET', '/api/me', { headers: { cookie: 'flagt_test_user=u1' } });
    expect(me.status).toBe(401);
  });
});
