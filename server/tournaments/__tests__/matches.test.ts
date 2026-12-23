import { eq } from 'drizzle-orm';
import { beforeEach, describe, expect, it } from 'vitest';
import { matches } from '../../db/schema';
import { call, createTestApp } from '../../test/client';
import type { TestApp } from '../../test/client';
import { refreshPairings } from '../matches';
import { alice, get, ok, patch, save, schedule, scheduled, setStatus } from './helpers';

let t: TestApp;
beforeEach(async () => {
  t = await createTestApp();
});

const token = (id: string) => call(t.app, 'POST', `/api/matches/${id}/token`, { user: alice, body: {} });

describe('makeSchedule', () => {
  it('tạo 7 trận, mỗi trận một token dài, đội đã xếp sẵn', async () => {
    const b = await scheduled(t);
    expect(b.matches).toHaveLength(7);
    const tokens = b.matches.map((m) => b.tokens[m.id]!);
    expect(new Set(tokens).size).toBe(7);
    for (const tk of tokens) expect(tk.length).toBeGreaterThanOrEqual(32);
    expect(b.matches[0]).toMatchObject({
      key: 'rr1',
      homeId: b.setup.teams[0]!.id,
      awayId: b.setup.teams[1]!.id,
      status: 'scheduled',
      refMainId: null,
      plays: [],
    });
    expect(b.matches[6]).toMatchObject({ key: 'final', homeId: null, awayId: null });
  });

  it('gọi lại khi chưa bắt đầu thì thay lịch; đã bắt đầu thì 409 locked', async () => {
    const b = await scheduled(t);
    const next = await ok(await schedule(t, b));
    expect(next.matches).toHaveLength(7);
    expect(next.rev).toBeGreaterThan(b.rev);
    expect(next.matches[0]!.id).not.toBe(b.matches[0]!.id);

    expect((await schedule(t, b)).status).toBe(409);
    await setStatus(t, next.matches[0]!.id, 'live');
    const res = await schedule(t, next);
    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({ error: 'locked' });
    expect((await get(t, b.id)).matches.map((m) => m.id)).toEqual(next.matches.map((m) => m.id));
  });
});

describe('patchMatch', () => {
  it('đổi giờ, sân, trọng tài, cài riêng; null để xóa', async () => {
    const b = await scheduled(t);
    const id = b.matches[0]!.id;
    const [r1, r2] = b.setup.referees;
    const stats = { ...b.setup.stats, pbu: true };
    const clock = { ...b.setup.clock, periodMin: 10 };
    const next = await ok(
      await patch(t, id, {
        field: 2,
        round: 3,
        ord: 9,
        startTime: '10:15',
        refMainId: r1!.id,
        refSideId: r2!.id,
        statsOverride: stats,
        clockOverride: clock,
      }),
    );
    expect(next.rev).toBeGreaterThan(b.rev);
    expect(next.matches.find((m) => m.id === id)).toMatchObject({
      field: 2,
      round: 3,
      ord: 9,
      startTime: '10:15',
      refMainId: r1!.id,
      refSideId: r2!.id,
      statsOverride: { ...stats, pbu: false },
      clockOverride: clock,
    });
    const cleared = await ok(
      await patch(t, id, { refMainId: null, refSideId: null, statsOverride: null, clockOverride: null }),
    );
    expect(cleared.matches.find((m) => m.id === id)).toMatchObject({
      refMainId: null,
      refSideId: null,
      statsOverride: null,
      clockOverride: null,
    });
  });

  it('trọng tài lạ 422, dữ liệu sai dạng 400', async () => {
    const b = await scheduled(t);
    const id = b.matches[0]!.id;
    expect((await patch(t, id, { refMainId: 'nobody' })).status).toBe(422);
    for (const body of [{ field: 3 }, { round: 1.5 }, { startTime: '25:00' }, { status: 'final' }]) {
      expect((await patch(t, id, body)).status).toBe(400);
    }
    expect((await patch(t, 'nope', { ord: 1 })).status).toBe(404);
  });

  it('trận đang đá: đổi trọng tài được, đổi stats và luật giờ bị khóa', async () => {
    const b = await scheduled(t);
    const id = b.matches[0]!.id;
    await setStatus(t, id, 'live');
    await ok(await patch(t, id, { refMainId: b.setup.referees[0]!.id }));
    for (const body of [{ statsOverride: b.setup.stats }, { clockOverride: null }]) {
      const res = await patch(t, id, body);
      expect(res.status).toBe(409);
      expect(await res.json()).toMatchObject({ error: 'locked' });
    }
  });
});

describe('newToken', () => {
  it('đổi token và đặt writerId về null', async () => {
    const b = await scheduled(t);
    const id = b.matches[0]!.id;
    await t.db.update(matches).set({ writerId: 'w1' }).where(eq(matches.id, id));
    const next = await ok(await token(id));
    expect(next.rev).toBeGreaterThan(b.rev);
    expect(next.tokens[id]).not.toBe(b.tokens[id]);
    expect(next.tokens[id]!.length).toBeGreaterThanOrEqual(32);
    const [row] = await t.db.select().from(matches).where(eq(matches.id, id));
    expect(row?.writerId).toBeNull();
  });
});

describe('refreshPairings', () => {
  it('đủ 6 trận vòng tròn thì điền chung kết; saveSetup đổi điểm xếp hạng thì cặp đổi theo', async () => {
    const b = await scheduled(t);
    const [a, c, , e] = b.setup.teams.map((team) => team.id);
    // Teams in seed order: a (win, draw, loss), c (three draws), d (draw, two losses), e (two wins, draw).
    const scores: Record<string, [number, number]> = {
      rr1: [6, 6],
      rr2: [0, 6],
      rr3: [6, 0],
      rr4: [6, 6],
      rr5: [0, 6],
      rr6: [6, 6],
    };
    const final = b.matches.find((m) => m.key === 'final')!;
    for (const m of b.matches) {
      const manual = scores[m.key];
      if (!manual) continue;
      await t.db
        .update(matches)
        .set({ status: 'final', manual: { home: manual[0], away: manual[1] } })
        .where(eq(matches.id, m.id));
    }
    const pair = async () => {
      const m = (await get(t, b.id)).matches.find((x) => x.id === final.id)!;
      return [m.homeId, m.awayId];
    };

    await refreshPairings(t.db, b.id);
    // Win 3, draw 1: e 7, a 4, c 3, d 1.
    expect(await pair()).toEqual([e, a]);

    const current = await get(t, b.id);
    const next = await ok(
      await save(t, current, { ...current.setup, standingPoints: { win: 3, draw: 3, loss: 0 } }),
    );
    const after = next.matches.find((m) => m.id === final.id)!;
    // Win 3, draw 3: e and c 9 (head to head drawn, e better on difference), a 6, d 3.
    expect([after.homeId, after.awayId]).toEqual([e, c]);
  });
});
