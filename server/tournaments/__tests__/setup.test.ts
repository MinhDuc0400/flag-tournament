import { eq } from 'drizzle-orm';
import { beforeEach, describe, expect, it } from 'vitest';
import { OrganizerBundleSchema } from '@/api/contract';
import { matches, people } from '../../db/schema';
import { call, createTestApp } from '../../test/client';
import type { TestApp } from '../../test/client';
import { addPlay, alice, bob, create, fill, get, ok, save, schedule, scheduled, setStatus } from './helpers';

let t: TestApp;
beforeEach(async () => {
  t = await createTestApp();
});

describe('createTournament / getTournament', () => {
  it('tạo giải mặc định, đọc lại đúng theo contract', async () => {
    const b = await create(t);
    expect(() => OrganizerBundleSchema.parse(b)).not.toThrow();
    expect(b.setup.teams).toHaveLength(4);
    expect(b.matches).toEqual([]);
    expect(b.viewSlug.length).toBeGreaterThanOrEqual(16);
    expect(await get(t, b.id)).toEqual(b);
  });

  it('cần đăng nhập', async () => {
    expect((await call(t.app, 'GET', '/api/tournaments')).status).toBe(401);
    expect((await call(t.app, 'POST', '/api/tournaments', { body: {} })).status).toBe(401);
  });
});

describe('saveSetup', () => {
  it('lưu bản nháp thiếu người được; makeSchedule trả 422 kèm SetupIssue', async () => {
    const b = await create(t);
    const draft = { ...b.setup, name: 'Nháp' };
    const saved = await ok(await save(t, b, draft));
    expect(saved.setup.name).toBe('Nháp');
    expect(saved.rev).toBeGreaterThan(b.rev);

    const res = await schedule(t, saved);
    expect(res.status).toBe(422);
    const body = (await res.json()) as { error: string; details: unknown[] };
    expect(body.error).toBe('invalid');
    expect(body.details).toContainEqual(expect.objectContaining({ step: 'teams', code: 'rosterTooSmall' }));
  });

  it('rev cũ trả 409 stale và không đổi dữ liệu', async () => {
    const b = await create(t);
    const saved = await ok(await save(t, b, fill(b.setup)));
    const res = await save(t, b, { ...saved.setup, name: 'Ghi đè' });
    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({ error: 'stale' });
    expect(await get(t, b.id)).toEqual(saved);
  });

  it('cầu thủ mới được tạo people; giải thứ hai dùng lại không tạo thêm', async () => {
    const b = await create(t);
    const saved = await ok(await save(t, b, fill(b.setup)));
    const first = saved.setup.teams[0]!.players[0]!;
    expect(first.personId).toEqual(expect.any(String));
    expect(await t.db.select().from(people)).toHaveLength(20);

    const second = await create(t);
    const setup = fill(second.setup, 'b');
    setup.teams.forEach((team, i) =>
      team.players.forEach((p, n) => (p.personId = saved.setup.teams[i]!.players[n]!.personId)),
    );
    const again = await ok(await save(t, second, setup));
    expect(again.setup.teams[0]!.players[0]!.personId).toBe(first.personId);
    expect(await t.db.select().from(people)).toHaveLength(20);

    const res = await call(t.app, 'GET', '/api/people', { user: alice });
    const { items } = (await res.json()) as { items: { id: string; name: string }[] };
    expect(items).toHaveLength(20);
    expect(items).toContainEqual({ id: first.personId, name: first.name });
    const other = await call(t.app, 'GET', '/api/people', { user: bob });
    expect(await other.json()).toEqual({ items: [] });
  });

  it('đổi tên cầu thủ đổi luôn people.name; cầu thủ chưa có tên không tạo people', async () => {
    const b = await create(t);
    const setup = fill(b.setup);
    setup.teams[0]!.players[1]!.name = '';
    const saved = await ok(await save(t, b, setup));
    expect(saved.setup.teams[0]!.players[1]!.personId).toBeNull();
    const player = saved.setup.teams[0]!.players[0]!;
    player.name = 'Tên mới';
    await ok(await save(t, saved, saved.setup));
    const [row] = await t.db.select().from(people).where(eq(people.id, player.personId!));
    expect(row?.name).toBe('Tên mới');
  });

  it('id hoặc personId của người khác bị từ chối 422, không ghi đè', async () => {
    const b = await create(t);
    const saved = await ok(await save(t, b, fill(b.setup)));
    const theirs = await create(t, bob);
    const personId = saved.setup.teams[0]!.players[0]!.personId;

    const cases = [
      fill(theirs.setup, 'a'), // player and referee ids already used
      { ...theirs.setup, teams: saved.setup.teams },
      { ...theirs.setup, referees: [saved.setup.referees[0]] },
    ];
    const stolen = fill(theirs.setup, 'c');
    stolen.teams[0]!.players[0]!.personId = personId;
    cases.push(stolen);
    const unknown = fill(theirs.setup, 'd');
    unknown.teams[0]!.players[0]!.personId = 'nobody';
    cases.push(unknown);
    const twice = fill(theirs.setup, 'e');
    twice.teams[1]!.players[0]!.id = twice.teams[0]!.players[0]!.id;
    cases.push(twice);

    for (const setup of cases) {
      const res = await save(t, theirs, setup, bob);
      expect(res.status).toBe(422);
      expect(await res.json()).toMatchObject({ error: 'invalid' });
    }
    expect(await get(t, b.id)).toEqual(saved);
  });

  it('cùng personId hai lần trong một giải vẫn lưu được', async () => {
    const b = await create(t);
    const saved = await ok(await save(t, b, fill(b.setup)));
    saved.setup.teams[1]!.players[0]!.personId = saved.setup.teams[0]!.players[0]!.personId;
    await ok(await save(t, saved, saved.setup));
  });

  it('body sai dạng trả 400', async () => {
    const b = await create(t);
    const bad = [
      { ...b.setup, extra: 1 },
      { ...b.setup, slotMin: 1.5 },
      { ...b.setup, name: 'x'.repeat(81) },
      { ...b.setup, name: 'a\u0000b' },
      { ...b.setup, teams: [...b.setup.teams, { ...b.setup.teams[0], id: 'x' }] },
      { ...b.setup, mvp: { ...b.setup.mvp, td: 1e9 } },
    ];
    for (const setup of bad) expect((await save(t, b, setup)).status).toBe(400);
  });

  it('chuẩn hóa stats: phá bóng cần play tấn công', async () => {
    const b = await create(t);
    const saved = await ok(await save(t, b, { ...b.setup, stats: { ...b.setup.stats, pbu: true } }));
    expect(saved.setup.stats.pbu).toBe(false);
  });

  it('người khác đọc hoặc sửa đều nhận 404', async () => {
    const b = await scheduled(t);
    const asBob = async (method: string, path: string, body?: unknown) =>
      (await call(t.app, method, path, { user: bob, body })).status;
    const match = b.matches[0]!.id;
    expect(await asBob('GET', `/api/tournaments/${b.id}`)).toBe(404);
    expect((await save(t, b, b.setup, bob)).status).toBe(404);
    expect((await schedule(t, b, bob)).status).toBe(404);
    expect(await asBob('PATCH', `/api/matches/${match}`, { ord: 3 })).toBe(404);
    expect(await asBob('POST', `/api/matches/${match}/token`, {})).toBe(404);
    expect(await asBob('GET', '/api/tournaments/%00')).toBe(404);
    expect(await (await call(t.app, 'GET', '/api/tournaments', { user: bob })).json()).toEqual({ items: [] });
  });

  it('đã có trận live: đổi format bị khóa, đổi tên cầu thủ được', async () => {
    const b = await scheduled(t);
    await setStatus(t, b.matches[0]!.id, 'live');

    const locked = await save(t, b, { ...b.setup, format: 'rr' });
    expect(locked.status).toBe(409);
    expect(await locked.json()).toEqual({ error: 'locked', details: ['format'] });

    b.setup.teams[0]!.players[0]!.name = 'Đổi tên';
    const saved = await ok(await save(t, b, b.setup));
    expect(saved.setup.teams[0]!.players[0]!.name).toBe('Đổi tên');
    expect(saved.matches.map((m) => m.id)).toEqual(b.matches.map((m) => m.id));
  });

  it('không xóa được cầu thủ đã có play', async () => {
    const b = await scheduled(t);
    const match = b.matches[0]!;
    const player = b.setup.teams[0]!.players[0]!;
    await setStatus(t, match.id, 'live');
    await addPlay(t, match.id, 'pl1', { type: 'sack', d: player.id, side: 'home', period: 1 });
    b.setup.teams[0]!.players.shift();
    const res = await save(t, b, b.setup);
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: 'locked', details: ['playerRemoved'] });
  });

  it('bỏ đội và trọng tài khi chưa đá: trận giữ lại, không còn id treo', async () => {
    let b = await scheduled(t);
    const ref = b.setup.referees[0]!.id;
    b = await ok(
      await call(t.app, 'PATCH', `/api/matches/${b.matches[0]!.id}`, {
        user: alice,
        body: { refMainId: ref, refSideId: ref },
      }),
    );
    const gone = b.setup.teams[0]!.id;
    const saved = await ok(await save(t, b, { ...b.setup, teams: b.setup.teams.slice(1), referees: [] }));
    expect(saved.matches).toHaveLength(7);
    for (const m of saved.matches) {
      expect([m.homeId, m.awayId]).not.toContain(gone);
      expect([m.refMainId, m.refSideId]).toEqual([null, null]);
    }
    expect(saved.matches[0]!.homeId).toBeNull();
    expect(saved.matches[0]!.awayId).toBe(b.matches[0]!.awayId);
  });
});

describe('listTournaments', () => {
  const list = async () => {
    const res = await call(t.app, 'GET', '/api/tournaments', { user: alice });
    return ((await res.json()) as { items: unknown[] }).items;
  };

  it('started khi có trận bắt đầu, finished khi mọi trận đã xong', async () => {
    const b = await scheduled(t);
    const item = { id: b.id, name: b.setup.name, date: b.setup.date, state: 'active' };
    expect(await list()).toEqual([{ ...item, started: false, scheduled: true, finished: false }]);
    await setStatus(t, b.matches[0]!.id, 'live');
    expect(await list()).toEqual([{ ...item, started: true, scheduled: true, finished: false }]);

    for (const m of b.matches) await setStatus(t, m.id, 'final');
    // A drawn final has no winner, so the tournament is not finished.
    expect(await list()).toEqual([{ ...item, started: true, scheduled: true, finished: false }]);
    const final = b.matches.find((m) => m.stage === 'final')!;
    await t.db
      .update(matches)
      .set({ homeId: b.setup.teams[0]!.id, awayId: b.setup.teams[1]!.id, manual: { home: 6, away: 0 } })
      .where(eq(matches.id, final.id));
    expect(await list()).toEqual([{ ...item, started: true, scheduled: true, finished: true }]);
  });
});
