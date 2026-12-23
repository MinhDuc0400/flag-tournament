import { eq } from 'drizzle-orm';
import { beforeEach, describe, expect, it } from 'vitest';
import type { OrganizerBundle, PushBody } from '@/api/contract';
import { matchScore } from '@/domain/bundle';
import type { Play } from '@/domain/types';
import { matches } from '../../db/schema';
import { call, createTestApp } from '../../test/client';
import type { TestApp } from '../../test/client';
import { alice, get, ok, save, scheduled } from '../../tournaments/__tests__/helpers';
import {
  body,
  claim,
  live,
  matchByKey,
  peek,
  play,
  push,
  pushed,
  refused,
  row,
  snapshot,
  td,
  tokenOf,
} from './helpers';

let t: TestApp;
let b: OrganizerBundle;
let token: string;
beforeEach(async () => {
  t = await createTestApp();
  b = await scheduled(t);
  token = tokenOf(b, 'rr1');
  expect((await claim(t, token, 'A')).status).toBe(200);
});

const current = async () => matchByKey(await get(t, b.id), 'rr1');

describe('gửi play', () => {
  it('cùng pushId hai lần: 200 cả hai, không ghi lại', async () => {
    const first = body({ plays: [row('p1')] });
    await pushed(await push(t, token, first));
    const { rev } = await get(t, b.id);
    await pushed(await push(t, token, { ...first, plays: [row('p1'), row('p2')] }));
    expect((await current()).plays).toEqual([row('p1')]);
    expect((await get(t, b.id)).rev).toBe(rev);
  });

  it('play bị xóa thì tỉ số giảm; play sửa được ghi đè', async () => {
    await pushed(await push(t, token, body({ plays: [row('p1'), row('p2', td(), 2)] })));
    expect(matchScore(await current()).home).toBe(12);
    await pushed(await push(t, token, body({ plays: [row('p2', td(), 2, true)] })));
    const m = await current();
    expect(matchScore(m).home).toBe(6);
    expect(m.plays).toHaveLength(2);
  });

  it('nhịp giữ kết nối: trả ctx mới, không tăng rev, không ghi', async () => {
    await pushed(await push(t, token, body()));
    const before = await get(t, b.id);
    const setup = structuredClone(before.setup);
    setup.teams[0]!.players.push({ id: 'late', personId: null, name: 'Đến muộn', jersey: '99', isQb: false });
    const saved = await ok(await save(t, before, setup));
    // jsonb may hand keys back in another order.
    const reordered = { ...live, startQb: { away: null, home: null } };
    const { ctx } = await pushed(await push(t, token, body({ live: reordered })));
    expect(ctx.home!.players.map((p) => p.id)).toContain('late');
    const after = await get(t, b.id);
    expect(after.rev).toBe(saved.rev);
    expect(matchByKey(after, 'rr1').lastPushAt).toBe(matchByKey(before, 'rr1').lastPushAt);
  });

  it('đổi live hoặc status thì ghi và tăng rev', async () => {
    await pushed(await push(t, token, body()));
    const { rev } = await get(t, b.id);
    await pushed(await push(t, token, body({ live: { ...live, breakUntil: 5 } })));
    await pushed(await push(t, token, body({ status: 'review', live: { ...live, breakUntil: 5 } })));
    const next = await get(t, b.id);
    expect(next.rev).toBe(rev + 2);
    expect(matchByKey(next, 'rr1')).toMatchObject({ status: 'review', live: { breakUntil: 5 } });
    await pushed(await push(t, token, body()));
    expect((await current()).status).toBe('live');
  });

  it('pbu không kèm offense thì bị bỏ', async () => {
    const stats = { ...live.stats, offense: false, pbu: true };
    await pushed(await push(t, token, body({ live: { ...live, stats } })));
    expect((await current()).live!.stats.pbu).toBe(false);
  });

  it('chưa đủ hai đội thì không bắt đầu được', async () => {
    const final = tokenOf(b, 'final');
    await claim(t, final, 'A');
    await refused(await push(t, final, body()), 422, 'invalid');
    await refused(await push(t, final, body({ status: 'review' })), 422, 'invalid');
    await pushed(await push(t, final, body({ status: 'scheduled' })));
  });

  it('cần live khi đã bắt đầu, không quay về scheduled', async () => {
    await refused(await push(t, token, body({ live: null })), 422, 'invalid');
    await refused(await push(t, token, body({ status: 'scheduled', plays: [row('p1')] })), 422, 'invalid');
    await pushed(await push(t, token, body()));
    await refused(await push(t, token, body({ status: 'scheduled' })), 422, 'invalid');
  });

  it('cầu thủ phải thuộc một trong hai đội của trận', async () => {
    const own = b.setup.teams[1]!.players[0]!.id;
    const stranger = b.setup.teams[2]!.players[0]!.id;
    const bad: Play[] = [
      td('home', stranger),
      { type: 'pull', side: 'home', period: 1, d: 'nobody-at-all' },
      { type: 'int', side: 'home', period: 1, d: null, passer: stranger },
      { type: 'qb', side: 'home', period: 1, r: stranger },
    ];
    for (const data of bad) {
      await refused(await push(t, token, body({ plays: [row('p1', data)] })), 422, 'invalid');
    }
    const startQb = { home: stranger, away: null };
    await refused(await push(t, token, body({ live: { ...live, startQb } })), 422, 'invalid');
    await pushed(
      await push(
        t,
        token,
        body({
          live: { ...live, startQb: { home: own, away: null } },
          plays: [
            row('p1', td('home', own)),
            row('p2', { type: 'incomplete', side: 'home', period: 1, d: 'none', passer: null }),
            row('p3', { type: 'run', side: 'home', period: 1, r: null, d: 'out' }),
          ],
        }),
      ),
    );
  });

  it('cầu thủ lạ: details liệt kê id của play và QB xuất phát', async () => {
    const own = b.setup.teams[0]!.players[0]!.id;
    const stranger = b.setup.teams[2]!.players[0]!.id;
    const res = await push(
      t,
      token,
      body({
        live: { ...live, startQb: { home: 'gone-qb', away: stranger } },
        plays: [row('p1', td('home', own)), row('p2', td('home', stranger), 2)],
      }),
    );
    expect([res.status, await res.json()]).toEqual([
      422,
      { error: 'invalid', details: { unknownPlayers: [stranger, 'gone-qb'] } },
    ]);
    expect((await current()).plays).toEqual([]);
  });

  it('gửi lại pushId đã lưu sau khi máy khác giành quyền: 200, không ghi; push mới 409 taken', async () => {
    const first = body({ plays: [row('p1')] });
    await pushed(await push(t, token, first));
    expect((await claim(t, token, 'B', true)).status).toBe(200);
    const before = await get(t, b.id);
    await pushed(await push(t, token, { ...first, plays: [row('p1'), row('p2', td(), 2)] }));
    const after = await get(t, b.id);
    expect(after.rev).toBe(before.rev);
    expect(matchByKey(after, 'rr1')).toEqual(matchByKey(before, 'rr1'));
    await refused(await push(t, token, body({ plays: [row('p3', td(), 3)] })), 409, 'taken');
  });

  it('giới hạn kích thước: 422 invalid, không ghi gì', async () => {
    const adjust = (delta: number, reason = ''): Play => ({
      type: 'adjust',
      side: 'home',
      period: 1,
      delta,
      reason,
    });
    const bad: unknown[] = [
      body({ plays: [row('p1', adjust(51))] }),
      body({ plays: [row('p1', adjust(1.5))] }),
      body({ plays: [row('p1', adjust(1, 'x'.repeat(201)))] }),
      body({ plays: [row('p1', { ...td(), period: 21 })] }),
      body({ plays: [row('x'.repeat(65))] }),
      body({ plays: [{ ...row('p1'), ord: null as unknown as number }] }),
      body({ plays: [row('p1'), row('p1')] }),
      body({ plays: Array.from({ length: 1001 }, (_, i) => row(`p${i}`)) }),
    ];
    for (const b2 of bad) await refused(await push(t, token, b2 as PushBody), 422, 'invalid');
    expect((await current()).plays).toEqual([]);
  });

  it('play đã lưu và không đổi thì không kiểm tra lại cầu thủ', async () => {
    const own = b.setup.teams[0]!.players[4]!.id;
    await pushed(await push(t, token, body({ plays: [row('p1', td('home', own))] })));
    // Both teams drop out of the match, so the stored player is on neither roster any more.
    await t.db
      .update(matches)
      .set({ homeId: b.setup.teams[2]!.id })
      .where(eq(matches.id, matchByKey(b, 'rr1').id));
    await pushed(await push(t, token, body({ plays: [row('p1', td('home', own), 1, true)] })));
  });
});

describe('kết thúc trận', () => {
  it('vòng tròn hòa được; gửi lại đúng push thì 200, push khác 409 closed', async () => {
    const last = body({ status: 'final', plays: [row('p1', td('home')), row('p2', td('away'), 2)] });
    await pushed(await push(t, token, last));
    const { rev } = await get(t, b.id);
    await pushed(await push(t, token, last));
    await refused(await push(t, token, body()), 409, 'closed');
    await refused(await push(t, token, body({ writerId: 'B' })), 409, 'closed');
    expect((await get(t, b.id)).rev).toBe(rev);
    const m = await current();
    expect(m.status).toBe('final');
    expect(matchScore(m)).toEqual({ home: 6, away: 6 });
  });

  it('chung kết hòa thì 422 tie, gộp cả play đã lưu', async () => {
    const [x, y] = b.setup.teams;
    await t.db
      .update(matches)
      .set({ homeId: x!.id, awayId: y!.id })
      .where(eq(matches.id, matchByKey(b, 'final').id));
    const final = tokenOf(b, 'final');
    await claim(t, final, 'A');
    await pushed(await push(t, final, body({ plays: [row('p1', td('home'))] })));
    const tying = body({ status: 'final', plays: [row('p2', td('away'), 2)] });
    await refused(await push(t, final, tying), 422, 'tie');
    expect(matchByKey(await get(t, b.id), 'final').plays).toHaveLength(1);
    await pushed(await push(t, final, body({ status: 'final', plays: [row('p2', td('away'), 2, true)] })));
  });

  it('trận vòng tròn thứ 6 xong thì điền chung kết đúng hạng 1, 2', async () => {
    const [a, c] = b.setup.teams;
    // The home side of every match wins, by more for the earlier matches.
    for (let i = 1; i <= 6; i += 1) {
      const plays = [
        row('p1', td('home')),
        row('p2', { type: 'adjust', side: 'home', period: 1, delta: 10 - i, reason: '' }, 2),
      ];
      expect(matchByKey(await get(t, b.id), 'final').homeId).toBeNull();
      await pushed(await play(t, tokenOf(b, `rr${i}`), 'final', plays));
    }
    // rr1 a>c, rr2 d>e, rr3 a>d, rr4 c>e, rr5 a>e, rr6 c>d: a 9 pts, c 6.
    const final = matchByKey(await get(t, b.id), 'final');
    expect([final.homeId, final.awayId]).toEqual([a!.id, c!.id]);
  });
});

describe('thứ tự push', () => {
  const seqOf = async () =>
    (await t.db.select().from(matches).where(eq(matches.scorerToken, token)))[0]!.lastPushSeq;

  it('push cũ đến muộn: 200 kèm ctx, không ghi gì', async () => {
    await snapshot(await claim(t, token, 'A'));
    await pushed(await push(t, token, body({ seq: 10, plays: [row('p1')] })));
    await pushed(await push(t, token, body({ seq: 11, plays: [row('p1', td('away'))] })));
    for (const seq of [10, 11]) {
      const ok = await pushed(await push(t, token, body({ seq, status: 'review', plays: [row('p1')] })));
      expect(ok.ctx.matchId).toBeTruthy();
    }
    const snap = await snapshot(await peek(t, token));
    expect([snap.status, snap.plays]).toEqual(['live', [row('p1', td('away'))]]);
    expect(await seqOf()).toBe(11);
  });

  it('thiếu seq hoặc seq âm, lẻ thì 422', async () => {
    await snapshot(await claim(t, token, 'A'));
    const { seq: _seq, ...missing } = body();
    await refused(await push(t, token, missing as PushBody), 422, 'invalid');
    await refused(await push(t, token, body({ seq: -1 })), 422, 'invalid');
    await refused(await push(t, token, body({ seq: 1.5 })), 422, 'invalid');
  });

  it('đổi máy ghi, đổi link, manual thì đếm lại từ đầu; seq không lộ ra bundle', async () => {
    const id = matchByKey(b, 'rr1').id;
    const store = async (writerId: string) => {
      await snapshot(await claim(t, token, writerId, true));
      await pushed(await push(t, token, body({ writerId, seq: 50, plays: [row('p1')] })));
      expect(await seqOf()).toBe(50);
    };
    await store('A');
    await snapshot(await claim(t, token, 'A'));
    expect(await seqOf()).toBe(50);
    expect(await (await peek(t, token)).text()).not.toContain('lastPushSeq');
    const bundle = await get(t, b.id);
    const open = await call(t.app, 'GET', `/api/public/${bundle.viewSlug}`);
    expect(JSON.stringify(bundle) + (await open.text())).not.toContain('lastPushSeq');

    await snapshot(await claim(t, token, 'B', true));
    expect(await seqOf()).toBeNull();

    await store('A');
    const manual = `/api/matches/${id}/manual`;
    await ok(await call(t.app, 'POST', manual, { user: alice, body: { home: 6, away: 0 } }));
    expect(await seqOf()).toBeNull();
    await t.db.update(matches).set({ lastPushSeq: 50 }).where(eq(matches.id, id));
    await ok(
      await call(t.app, 'DELETE', manual, {
        user: alice,
        headers: { 'content-type': 'application/json' },
      }),
    );
    expect(await seqOf()).toBeNull();

    await store('A');
    const next = await ok(await call(t.app, 'POST', `/api/matches/${id}/token`, { user: alice, body: {} }));
    token = tokenOf(next, 'rr1');
    expect(await seqOf()).toBeNull();
  });
});
