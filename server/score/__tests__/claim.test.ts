import { eq, sql } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { OrganizerBundle } from '@/api/contract';
import { matches } from '../../db/schema';
import { call, createTestApp } from '../../test/client';
import type { TestApp } from '../../test/client';
import { alice, get, ok, patch, scheduled } from '../../tournaments/__tests__/helpers';
import { body, claim, matchByKey, peek, push, pushed, refused, row, snapshot, tokenOf } from './helpers';

let t: TestApp;
let b: OrganizerBundle;
let token: string;
beforeEach(async () => {
  t = await createTestApp();
  b = await scheduled(t);
  token = tokenOf(b, 'rr1');
});
afterEach(() => vi.restoreAllMocks());

describe('scorePeek', () => {
  it('trả ngữ cảnh trận, không lộ email, personId, viewSlug, token hay writerId', async () => {
    const id = matchByKey(b, 'rr1').id;
    const next = await ok(await patch(t, id, { refMainId: b.setup.referees[0]!.id }));
    await snapshot(await claim(t, token, 'writer-secret'));
    const res = await peek(t, token);
    const text = await res.clone().text();
    const snap = await snapshot(res);

    expect(snap).toMatchObject({
      status: 'scheduled',
      live: null,
      plays: [],
      lastPushAt: null,
      manual: null,
    });
    expect(snap.ctx).toMatchObject({
      tournamentName: 'Giải mùa đông',
      matchId: id,
      label: 'Lượt 1 Sân 1',
      stage: 'rr',
      field: 1,
      startTime: '08:00',
      refMain: 'Trọng tài 1',
      refSide: null,
      defaults: { stats: b.setup.stats, clock: b.setup.clock },
    });
    const team = next.setup.teams[0]!;
    expect(snap.ctx.home).toEqual({
      id: team.id,
      name: 'Đội 1',
      color: team.color,
      players: team.players.map(({ id: pid, name, jersey, isQb }) => ({ id: pid, name, jersey, isQb })),
    });
    const secrets = [
      'a@b.test',
      'personId',
      'writerId',
      'writer-secret',
      next.viewSlug,
      team.players[0]!.personId!,
      ...Object.values(next.tokens),
    ];
    for (const secret of secrets) expect(text).not.toContain(secret);
  });

  it('writer là none, you hoặc other', async () => {
    const writer = async (w?: string) =>
      ((await (await peek(t, token, w)).json()) as { writer: string }).writer;
    expect(await writer('A')).toBe('none');
    await snapshot(await claim(t, token, 'A'));
    expect(await writer('A')).toBe('you');
    expect(await writer('B')).toBe('other');
    expect(await writer()).toBe('other');
  });
});

describe('scoreClaim', () => {
  it('mỗi lúc một máy ghi; giành quyền thì máy cũ không ghi được nữa', async () => {
    await snapshot(await claim(t, token, 'A'));
    await refused(await claim(t, token, 'B'), 409, 'taken');
    await pushed(await push(t, token, body({ plays: [row('p1')] })));

    const taken = await snapshot(await claim(t, token, 'B', true));
    expect(taken.plays).toEqual([row('p1')]);
    expect(taken.status).toBe('live');
    expect(taken.lastPushAt).not.toBeNull();

    await refused(await push(t, token, body({ plays: [row('p2')] })), 409, 'taken');
    expect((await snapshot(await peek(t, token))).plays).toEqual([row('p1')]);
  });

  it('claim lại bằng cùng writerId được; chưa claim thì push 409 taken', async () => {
    await refused(await push(t, token, body()), 409, 'taken');
    await snapshot(await claim(t, token, 'A'));
    await snapshot(await claim(t, token, 'A'));
  });

  it('trận đã xong: claim 409 closed, peek vẫn xem được', async () => {
    await t.db
      .update(matches)
      .set({ status: 'final' })
      .where(eq(matches.id, matchByKey(b, 'rr1').id));
    await refused(await claim(t, token, 'A'), 409, 'closed');
    expect((await snapshot(await peek(t, token))).status).toBe('final');
  });

  it('kết quả nhập tay: peek kèm tỉ số, claim 409; bỏ kết quả thì claim lại được', async () => {
    const path = `/api/matches/${matchByKey(b, 'rr1').id}/manual`;
    await ok(await call(t.app, 'POST', path, { user: alice, body: { home: 14, away: 6 } }));
    expect(await snapshot(await peek(t, token))).toMatchObject({
      status: 'final',
      live: null,
      manual: { home: 14, away: 6 },
    });
    await refused(await claim(t, token, 'A'), 409, 'closed');

    const json = { 'content-type': 'application/json' };
    await ok(await call(t.app, 'DELETE', path, { user: alice, headers: json }));
    expect(await snapshot(await claim(t, token, 'B'))).toMatchObject({ status: 'scheduled', manual: null });
  });

  it('token sai 404 ở cả ba route', async () => {
    await refused(await peek(t, 'nope'), 404, 'not-found');
    await refused(await peek(t, '%00'), 404, 'not-found');
    await refused(await claim(t, 'nope', 'A'), 404, 'not-found');
    await refused(await push(t, 'nope', body()), 404, 'not-found');
  });
});

describe('log khi lỗi', () => {
  it('không ghi token hay tham số truy vấn', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    await t.db.execute(sql`alter table matches rename to matches_gone`);
    expect((await peek(t, token)).status).toBe(500);
    expect((await claim(t, token, 'writer-secret')).status).toBe(500);
    const output = log.mock.calls.flat().map(String).join('\n');
    expect(output).not.toContain(token);
    expect(output).not.toContain('writer-secret');
    expect(output).toContain('Failed query');
    expect(output).toContain('42P01');
    expect(log.mock.calls.flat().every((arg) => typeof arg === 'string')).toBe(true);
  });
});

describe('token mới', () => {
  it('link cũ hết hiệu lực', async () => {
    await snapshot(await claim(t, token, 'A'));
    const id = matchByKey(b, 'rr1').id;
    await ok(await call(t.app, 'POST', `/api/matches/${id}/token`, { user: alice, body: {} }));
    await refused(await push(t, token, body()), 404, 'not-found');
    expect((await get(t, b.id)).tokens[id]).not.toBe(token);
  });
});
