import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError, apiCall, NetworkError, scoreApi, TIMEOUT_MS } from '@/api/client';

const respond = (status: number, body: string) => {
  const fetch = vi.fn<typeof globalThis.fetch>(async () => new Response(body, { status }));
  vi.stubGlobal('fetch', fetch);
  return fetch;
};

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('api client', () => {
  it('điền tham số, gửi JSON; DELETE cũng có content-type', async () => {
    const fetch = respond(200, '{}');
    await apiCall('clearManual', { params: { id: 'a/b' } });
    expect(fetch.mock.calls[0]![0]).toBe('/api/matches/a%2Fb/manual');
    expect(fetch.mock.calls[0]![1]).toMatchObject({
      method: 'DELETE',
      headers: { 'content-type': 'application/json' },
    });
    await scoreApi.peek('t', 'w 1').catch(() => undefined);
    expect(fetch.mock.calls[1]![0]).toBe('/api/score/t?w=w+1');
    expect(fetch.mock.calls[1]![1]).not.toHaveProperty('headers');
  });

  it('lỗi API giữ code, status, details; trang lỗi lạ là unknown', async () => {
    respond(422, JSON.stringify({ error: 'invalid', details: { unknownPlayers: ['x'] } }));
    await expect(apiCall('me')).rejects.toMatchObject({
      code: 'invalid',
      status: 422,
      details: { unknownPlayers: ['x'] },
    });
    respond(502, '<html>');
    await expect(apiCall('me')).rejects.toEqual(expect.any(ApiError));
    await expect(apiCall('me')).rejects.toMatchObject({ code: 'unknown', status: 502 });
  });

  it('200 không phải của API (cổng wifi) và mất mạng đều là NetworkError', async () => {
    respond(200, '<html>login</html>');
    await expect(scoreApi.claim('t', 'w', false)).rejects.toBeInstanceOf(NetworkError);
    respond(200, '{}');
    await expect(
      scoreApi.push('t', { writerId: 'w', pushId: 'p', seq: 1, status: 'live', live: null, plays: [] }),
    ).rejects.toBeInstanceOf(NetworkError);
    vi.stubGlobal('fetch', () => Promise.reject(new TypeError('offline')));
    await expect(apiCall('me')).rejects.toBeInstanceOf(NetworkError);
  });

  it('quá 15 giây thì hủy', async () => {
    vi.useFakeTimers();
    vi.stubGlobal(
      'fetch',
      (_: string, init: RequestInit) =>
        new Promise((_resolve, reject) => {
          init.signal!.addEventListener('abort', () => reject(new Error('aborted')));
        }),
    );
    const call = expect(apiCall('me')).rejects.toBeInstanceOf(NetworkError);
    await vi.advanceTimersByTimeAsync(TIMEOUT_MS);
    await call;
    expect(TIMEOUT_MS).toBe(15_000);
  });
});
