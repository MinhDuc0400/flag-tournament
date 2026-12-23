// @vitest-environment node
/** A tournament deleted while a device is scoring it: nothing is lost, and restoring sends it all. */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { scoreApi } from '@/api/client';
import type { OrganizerBundle, TournamentAction } from '@/api/contract';
import { claim, peek, snapshot, tokenOf } from '../../../server/score/__tests__/helpers';
import { call, createTestApp } from '../../../server/test/client';
import type { TestApp } from '../../../server/test/client';
import { alice, ok, scheduled } from '../../../server/tournaments/__tests__/helpers';
import { db } from '../db';
import { beginMatch, openMatch, readMatch, record, setStatus } from '../matchStore';
import { flush } from '../sync';
import { liveState, td } from './fakes';

let t: TestApp;
let b: OrganizerBundle;
let token: string;
/** Set to drop the next answer to a request of this method, after the server has handled it. */
let lose: 'GET' | 'POST' | null = null;

beforeEach(async () => {
  await db.delete();
  await db.open();
  const stored = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => stored.get(key) ?? null,
    setItem: (key: string, value: string) => stored.set(key, value),
  });
  t = await createTestApp();
  b = await scheduled(t);
  token = tokenOf(b, 'rr1');
  lose = null;
  vi.stubGlobal('fetch', async (path: string, init: RequestInit) => {
    const res = await t.app(new Request(`http://localhost${path}`, init));
    if (init.method === lose) {
      lose = null;
      throw new TypeError('connection dropped');
    }
    return res;
  });
});
afterEach(() => vi.unstubAllGlobals());

const act = async (action: TournamentAction) =>
  ok(await call(t.app, 'POST', `/api/tournaments/${b.id}/state`, { user: alice, body: { action } }));

async function start(): Promise<void> {
  expect(await openMatch(token, scoreApi)).toBe('write');
  await beginMatch(token, liveState({ startQb: { home: null, away: null } }), Date.now());
  await record(token, td(), Date.now());
}

const local = async () => (await readMatch(token))!;
const serverPlays = async () => (await snapshot(await peek(t, token))).plays;

it('play chưa gửi ở lại máy, ghi tiếp được, khôi phục thì tới đủ, mỗi play một lần', async () => {
  await start();
  await act('delete');
  expect(await flush(token, scoreApi)).toBe('refused');
  await record(token, td(), Date.now());
  expect(await flush(token, scoreApi)).toBe('refused');

  // The page reloaded while the tournament is still deleted.
  expect(await openMatch(token, scoreApi)).toBe('write');
  const held = await local();
  expect([held.match.mode, held.match.problem, held.unsent, held.matchUnsent]).toEqual([
    'write',
    'gone',
    2,
    true,
  ]);
  expect([held.plays.length, held.orphans, held.match.unsettled]).toEqual([2, [], false]);

  await act('restore');
  let outcome = await flush(token, scoreApi);
  while (outcome === 'more') outcome = await flush(token, scoreApi);
  expect(outcome).toBe('sent');
  expect((await serverPlays()).map((p) => p.id)).toEqual(held.plays.map((p) => p.id));
  const after = await local();
  expect([after.match.mode, after.match.problem, after.unsent, after.matchUnsent]).toEqual([
    'write',
    null,
    0,
    false,
  ]);
});

it('kết quả đã tới máy chủ nhưng mất phản hồi, rồi giải bị xóa: khôi phục thì gửi lại như cũ', async () => {
  await start();
  await setStatus(token, 'final');
  lose = 'POST';
  expect(await flush(token, scoreApi)).toBe('retry');
  await act('delete');
  expect(await flush(token, scoreApi)).toBe('refused');
  expect((await local()).match.mode).toBe('write');

  await act('restore');
  expect(await flush(token, scoreApi)).toBe('sent');
  const after = await local();
  expect([after.match.mode, after.unsent, after.matchUnsent, after.orphans]).toEqual(['write', 0, false, []]);
  expect(await serverPlays()).toHaveLength(1);
});

it('máy chưa bàn giao xong thì chờ tới khi khôi phục', async () => {
  await start();
  expect((await claim(t, token, 'B', true)).status).toBe(200);
  // The claim is refused, and the server's copy does not arrive.
  lose = 'GET';
  expect(await openMatch(token, scoreApi)).toBe('taken');
  expect((await local()).match.unsettled).toBe(true);

  await act('delete');
  expect(await flush(token, scoreApi)).toBe('retry');
  // It may not write, so it is told why; what it holds stays as it was.
  expect(await openMatch(token, scoreApi)).toBe('gone');
  const waiting = await local();
  expect([waiting.match.unsettled, waiting.plays.length, waiting.unsent, waiting.orphans]).toEqual([
    true,
    1,
    1,
    [],
  ]);

  await act('restore');
  expect(await flush(token, scoreApi)).toBe('idle');
  const after = await local();
  expect([after.match.unsettled, after.match.mode, after.orphans.length]).toEqual([false, 'taken', 1]);
});

it('máy chưa có bản nào của trận thì báo giải đã xóa và không lưu gì', async () => {
  await act('delete');
  expect(await openMatch(token, scoreApi)).toBe('gone');
  expect(await readMatch(token)).toBeUndefined();
  await act('restore');
  expect(await openMatch(token, scoreApi)).toBe('write');
});
