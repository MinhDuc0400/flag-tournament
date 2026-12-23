// @vitest-environment node
/** The store and the sync loop against the real server app. */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { scoreApi } from '@/api/client';
import type { OrganizerBundle } from '@/api/contract';
import { activePlays, scoreOf } from '@/domain/play';
import { createTestApp } from '../../../server/test/client';
import type { TestApp } from '../../../server/test/client';
import { peek, snapshot, tokenOf } from '../../../server/score/__tests__/helpers';
import { get, scheduled } from '../../../server/tournaments/__tests__/helpers';
import { db } from '../db';
import { beginMatch, openMatch, readMatch, record, setStatus } from '../matchStore';
import { flush } from '../sync';
import { liveState, td } from './fakes';

let t: TestApp;
let b: OrganizerBundle;
let token: string;
let loseReply = false;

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
  vi.stubGlobal('fetch', async (path: string, init: RequestInit) => {
    const res = await t.app(new Request(`http://localhost${path}`, init));
    if (loseReply) {
      loseReply = false;
      throw new TypeError('connection dropped');
    }
    return res;
  });
});
afterEach(() => vi.unstubAllGlobals());

it('claim, ghi, gửi, mất phản hồi final rồi gửi lại, đội hình đổi', async () => {
  expect(await openMatch(token, scoreApi)).toBe('write');
  const { ctx } = (await readMatch(token))!.match;
  const [scorer, gone] = ctx.home!.players;
  const live = liveState({ startQb: { home: scorer!.id, away: null } });
  await beginMatch(token, live, Date.now());
  await record(token, td(scorer!.id), Date.now());
  expect(await flush(token, scoreApi)).toBe('sent');
  // A heartbeat changes nothing and is accepted.
  expect(await flush(token, scoreApi)).toBe('sent');

  // A player who is not on either team is reported, replaced and sent again.
  await record(token, td(`${gone!.id}-gone`), Date.now());
  expect(await flush(token, scoreApi)).toBe('more');
  expect(await flush(token, scoreApi)).toBe('sent');

  await setStatus(token, 'final');
  loseReply = true;
  expect(await flush(token, scoreApi)).toBe('retry');
  expect(await flush(token, scoreApi)).toBe('sent');
  expect(await flush(token, scoreApi)).toBe('idle');

  const server = await snapshot(await peek(t, token));
  expect(server.status).toBe('final');
  expect(scoreOf(activePlays(server.plays))).toEqual({ home: 12, away: 0 });
  const local = (await readMatch(token))!;
  expect([local.unsent, local.matchUnsent, local.orphans]).toEqual([0, false, []]);
  expect(await openMatch(token, scoreApi)).toBe('closed');
  expect((await get(t, b.id)).matches.find((m) => m.id === ctx.matchId)!.status).toBe('final');
});

it('máy khác giành quyền: taken, rồi giành lại', async () => {
  await openMatch(token, scoreApi);
  await beginMatch(token, liveState({ startQb: { home: null, away: null } }), Date.now());
  await record(token, td(), Date.now());
  await t.app(
    new Request(`http://localhost/api/score/${token}/claim`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ writerId: 'B', force: true }),
    }),
  );
  expect(await flush(token, scoreApi)).toBe('idle');
  expect((await readMatch(token))!.orphans).toHaveLength(1);
  expect(await openMatch(token, scoreApi)).toBe('taken');
  expect(await openMatch(token, scoreApi, true)).toBe('write');
});
