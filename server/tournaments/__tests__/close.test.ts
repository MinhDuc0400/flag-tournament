import { eq } from 'drizzle-orm';
import { beforeEach, describe, expect, it } from 'vitest';
import type { OrganizerBundle } from '@/api/contract';
import { matchScore } from '@/domain/bundle';
import type { Play, PlayRow } from '@/domain/types';
import { matches, people } from '../../db/schema';
import { call, createTestApp } from '../../test/client';
import type { TestApp } from '../../test/client';
import {
  body,
  claim,
  live,
  matchByKey,
  play,
  push,
  pushed,
  refused,
  row,
  td,
  tokenOf,
} from '../../score/__tests__/helpers';
import { alice, bob, get, ok, save, scheduled, setStatus } from './helpers';

let t: TestApp;
let b: OrganizerBundle;
beforeEach(async () => {
  t = await createTestApp();
  b = await scheduled(t);
});

const id = (key: string) => matchByKey(b, key).id;
const current = async (key = 'rr1') => matchByKey(await get(t, b.id), key);
const manual = (key: string, home: number, away: number, user = alice) =>
  call(t.app, 'POST', `/api/matches/${id(key)}/manual`, { user, body: { home, away } });
const unmanual = (key: string, user = alice) =>
  call(t.app, 'DELETE', `/api/matches/${id(key)}/manual`, {
    user,
    headers: { 'content-type': 'application/json' },
  });
const edit = async (key: string, plays: PlayRow[], rev?: number, user = alice) =>
  call(t.app, 'PUT', `/api/matches/${id(key)}/plays`, {
    user,
    body: { rev: rev ?? (await get(t, b.id)).rev, plays },
  });
const picks = (order: string[], user = alice) =>
  call(t.app, 'POST', `/api/tournaments/${b.id}/picks`, { user, body: { order } });
const pair = async (key: string) => {
  const m = await current(key);
  return [m.homeId, m.awayId];
};
/** Round robin where the home side of every match wins: final is team 1 against team 2. */
async function roundRobin(): Promise<void> {
  for (let i = 1; i <= 6; i += 1) await ok(await manual(`rr${i}`, 20 - i, 0));
}

describe('setManual', () => {
  it('trận đang đá: tỉ số lấy từ manual, play giữ nguyên, push sau đó 409 closed', async () => {
    const token = tokenOf(b, 'rr1');
    await pushed(await play(t, token, 'live', [row('p1')]));
    const next = await ok(await manual('rr1', 2, 14));
    const m = matchByKey(next, 'rr1');
    expect(m).toMatchObject({ status: 'final', manual: { home: 2, away: 14 }, plays: [row('p1')] });
    expect(matchScore(m)).toEqual({ home: 2, away: 14 });
    await refused(await push(t, token, body()), 409, 'closed');
    const [stored] = await t.db.select().from(matches).where(eq(matches.id, m.id));
    expect(stored?.writerId).toBeNull();
    // Entering it again replaces the result.
    const again = await ok(await manual('rr1', 3, 0));
    expect(matchByKey(again, 'rr1').manual).toEqual({ home: 3, away: 0 });
    expect(again.rev).toBeGreaterThan(next.rev);
  });

  it('từ chối: thiếu đội, hòa ở trận loại trực tiếp, tỉ số sai, người khác', async () => {
    await refused(await manual('final', 6, 0), 422, 'invalid');
    for (const [h, a] of [
      [-1, 0],
      [201, 0],
      [1.5, 0],
    ] as const) {
      await refused(await manual('rr1', h, a), 400, 'bad-request');
    }
    await refused(await manual('rr1', 6, 0, bob), 404, 'not-found');
    await ok(await manual('rr1', 6, 6));
    await roundRobin();
    await refused(await manual('final', 6, 6), 422, 'tie');
    expect((await current('final')).status).toBe('scheduled');
    await ok(await manual('final', 200, 0));
  });
});

describe('clearManual', () => {
  it('về scheduled khi không có play, về review khi còn play; chung kết bỏ cặp', async () => {
    await roundRobin();
    expect(await pair('final')).not.toEqual([null, null]);
    await ok(await unmanual('rr1'));
    expect(await current()).toMatchObject({ status: 'scheduled', manual: null });
    expect(await pair('final')).toEqual([null, null]);

    const token = tokenOf(b, 'rr1');
    await pushed(await play(t, token, 'live', [row('p1')]));
    await ok(await manual('rr1', 1, 0));
    const next = await ok(await unmanual('rr1'));
    expect(matchByKey(next, 'rr1')).toMatchObject({ status: 'review', manual: null });
  });

  it('về scheduled thì xóa live, lastPushId và lastPushAt', async () => {
    const stored = async () =>
      (
        await t.db
          .select()
          .from(matches)
          .where(eq(matches.id, id('rr1')))
      )[0]!;
    await pushed(await play(t, tokenOf(b, 'rr1'), 'live', []));
    await ok(await manual('rr1', 1, 0));
    const before = await stored();
    expect([before.live, before.lastPushId, before.lastPushAt]).not.toContain(null);

    await ok(await unmanual('rr1'));
    expect(await stored()).toMatchObject({
      status: 'scheduled',
      live: null,
      lastPushId: null,
      lastPushAt: null,
    });
  });

  it('trận không có manual thì 409 locked', async () => {
    await refused(await unmanual('rr1'), 409, 'locked');
    await pushed(await play(t, tokenOf(b, 'rr1'), 'final', [row('p1')]));
    await refused(await unmanual('rr1'), 409, 'locked');
    await refused(await unmanual('rr1', bob), 404, 'not-found');
  });
});

describe('editPlays', () => {
  const player = (team: number, n = 0) => b.setup.teams[team]!.players[n]!.id;

  it('cầu thủ lạ: 422 kèm danh sách id, không ghi', async () => {
    await pushed(await play(t, tokenOf(b, 'rr1'), 'final', [row('p1')]));
    const res = await edit('rr1', [
      row('p1', td('home', player(2))),
      row('p2', { type: 'qb', side: 'home', period: 1, r: 'gone' }, 2),
      row('p3', td('home', player(2)), 3),
    ]);
    expect([res.status, await res.json()]).toEqual([
      422,
      { error: 'invalid', details: { unknownPlayers: [player(2), 'gone'] } },
    ]);
    expect((await current()).plays).toEqual([row('p1')]);
  });

  it('đổi người ghi TD, thay cả danh sách, trận vẫn final', async () => {
    await pushed(
      await play(t, tokenOf(b, 'rr1'), 'final', [row('p1', td('home', player(0))), row('p2', td(), 2)]),
    );
    const before = await get(t, b.id);
    const next = await ok(await edit('rr1', [row('p1', td('home', player(0, 1)))]));
    expect(next.rev).toBeGreaterThan(before.rev);
    expect(matchByKey(next, 'rr1')).toMatchObject({
      status: 'final',
      plays: [row('p1', td('home', player(0, 1)))],
    });
  });

  it('chỉ trận final, rev cũ 409 stale, cầu thủ lạ và id trùng 422', async () => {
    await refused(await edit('rr1', []), 409, 'locked');
    await pushed(await play(t, tokenOf(b, 'rr1'), 'final', [row('p1')]));
    const { rev } = await get(t, b.id);
    await refused(await edit('rr1', [], rev - 1), 409, 'stale');
    await refused(await edit('rr1', [row('p1', td('home', player(2)))]), 422, 'invalid');
    await refused(await edit('rr1', [row('p1'), row('p1')]), 422, 'invalid');
    await refused(await edit('rr1', [], undefined, bob), 404, 'not-found');
    expect((await current()).plays).toEqual([row('p1')]);
  });

  it('làm đổi hạng: chung kết chưa bắt đầu thì đổi cặp, đã bắt đầu thì giữ', async () => {
    const [a, c] = b.setup.teams.map((team) => team.id);
    for (const [key, home, away] of [
      ['rr2', 0, 6],
      ['rr3', 20, 0],
      ['rr4', 20, 0],
      ['rr5', 20, 0],
      ['rr6', 20, 0],
    ] as const) {
      await ok(await manual(key, home, away));
    }
    await pushed(await play(t, tokenOf(b, 'rr1'), 'final', [row('p1', td('home'))]));
    expect(await pair('final')).toEqual([a, c]);
    // Team 1 now loses rr1 heavily: team 2 goes top.
    const flipped: Play = { type: 'adjust', side: 'away', period: 1, delta: 50, reason: '' };
    await ok(await edit('rr1', [row('p1', flipped)]));
    expect(await pair('final')).toEqual([c, a]);

    await setStatus(t, id('final'), 'live');
    await ok(await edit('rr1', [row('p1', td('home'))]));
    expect(await pair('final')).toEqual([c, a]);
  });

  it('làm hòa trận loại trực tiếp thì 422 tie; có manual thì manual quyết định', async () => {
    await roundRobin();
    const token = tokenOf(b, 'final');
    await pushed(await play(t, token, 'final', [row('p1')]));
    const tied = [row('p1', td('home')), row('p2', td('away'), 2)];
    await refused(await edit('final', tied), 422, 'tie');
    expect((await current('final')).plays).toEqual([row('p1')]);
    await ok(await manual('final', 7, 0));
    await ok(await edit('final', tied));
  });
});

describe('setPicks', () => {
  it('thêm hoặc thay nhóm cùng tập đội, cặp đổi theo', async () => {
    const [a, c, d, e] = b.setup.teams.map((team) => team.id) as [string, string, string, string];
    for (let i = 1; i <= 6; i += 1) await ok(await manual(`rr${i}`, 6, 6));
    expect(await pair('final')).toEqual([null, null]);
    const first = await ok(await picks([e, d, c, a]));
    expect(await pair('final')).toEqual([e, d]);
    const second = await ok(await picks([a, c, d, e]));
    expect(second.picks).toEqual([[a, c, d, e]]);
    expect(second.rev).toBeGreaterThan(first.rev);
    expect(await pair('final')).toEqual([a, c]);
    const third = await ok(await picks([a, c]));
    expect(third.picks).toEqual([
      [a, c, d, e],
      [a, c],
    ]);
  });

  it('từ chối: quá ít, trùng, đội lạ, người khác', async () => {
    const [a, c] = b.setup.teams.map((team) => team.id) as [string, string];
    for (const order of [[], [a], [a, a], [a, 'nope'], [a, c, a, c, a]]) {
      await refused(await picks(order), 422, 'invalid');
    }
    await refused(await picks([a, c], bob), 404, 'not-found');
    expect((await get(t, b.id)).picks).toEqual([]);
  });
});

describe('saveSetup giữa giải', () => {
  it('gửi lại cầu thủ với personId null thì dùng lại người đã lưu', async () => {
    const draft = structuredClone(b.setup);
    for (const team of draft.teams) for (const p of team.players) p.personId = null;
    draft.teams[0]!.players[0]!.name = 'Tên mới';
    const count = (await t.db.select().from(people)).length;
    const next = await ok(await save(t, b, draft));
    expect(await t.db.select().from(people)).toHaveLength(count);
    const before = b.setup.teams.flatMap((team) => team.players.map((p) => p.personId));
    expect(next.setup.teams.flatMap((team) => team.players.map((p) => p.personId))).toEqual(before);
    const [renamed] = await t.db.select().from(people).where(eq(people.id, before[0]!));
    expect(renamed?.name).toBe('Tên mới');
  });

  it('QB xuất phát tính là đã dùng, không xóa được', async () => {
    const qb = b.setup.teams[0]!.players[0]!.id;
    const token = tokenOf(b, 'rr1');
    await claim(t, token, 'A');
    await pushed(await push(t, token, body({ live: { ...live, startQb: { home: qb, away: null } } })));
    const now = await get(t, b.id);
    const setup = structuredClone(now.setup);
    setup.teams[0]!.players = setup.teams[0]!.players.slice(1);
    const res = await save(t, now, setup);
    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({ error: 'locked', details: ['playerRemoved'] });
  });
});

describe('thứ tự trận', () => {
  it('trùng ord, lượt, sân thì xếp theo id', async () => {
    const [first, second] = [id('rr1'), id('rr2')].sort() as [string, string];
    // Updating the smaller id last puts it last in the table's own order.
    for (const matchId of [second, first]) {
      await t.db.update(matches).set({ ord: 0, round: 1, field: 1 }).where(eq(matches.id, matchId));
    }
    expect((await get(t, b.id)).matches.slice(0, 2).map((m) => m.id)).toEqual([first, second]);
  });
});
