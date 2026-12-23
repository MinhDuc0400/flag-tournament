import { eq } from 'drizzle-orm';
import { beforeEach, describe, expect, it } from 'vitest';
import type { OrganizerBundle, TournamentAction, TournamentList } from '@/api/contract';
import { API } from '@/api/routes';
import { tournaments } from '../../db/schema';
import { matchByKey, refused } from '../../score/__tests__/helpers';
import { call, createTestApp } from '../../test/client';
import type { TestApp } from '../../test/client';
import { alice, bob, create, fill, get, ok, patch, save, schedule, scheduled, setStatus } from './helpers';

let t: TestApp;
let b: OrganizerBundle;
beforeEach(async () => {
  t = await createTestApp();
  b = await scheduled(t);
});

const act = (id: string, action: TournamentAction, user = alice) =>
  call(t.app, 'POST', `/api/tournaments/${id}/state`, { user, body: { action } });

const list = async () =>
  ((await (await call(t.app, 'GET', '/api/tournaments', { user: alice })).json()) as TournamentList).items;

const manual = (matchId: string, home: number, away: number) =>
  call(t.app, 'POST', `/api/matches/${matchId}/manual`, { user: alice, body: { home, away } });

/** Gives every match a result, the stronger seed winning, until there is a final ranking. */
async function finish(id: string): Promise<OrganizerBundle> {
  for (;;) {
    const now = await get(t, id);
    const next = now.matches.find((m) => m.status !== 'final');
    if (!next) return now;
    const seed = (teamId: string | null) => now.setup.teams.findIndex((team) => team.id === teamId);
    const stronger = seed(next.homeId) < seed(next.awayId);
    await ok(await manual(next.id, stronger ? 12 : 0, stronger ? 0 : 12));
  }
}

describe('setTournamentState', () => {
  it('archives a finished tournament and takes it out again, repeats changing nothing', async () => {
    const done = await finish(b.id);
    expect(done.state).toBe('active');
    const archived = await ok(await act(b.id, 'archive'));
    expect([archived.state, archived.rev]).toEqual(['archived', done.rev + 1]);
    expect(await ok(await act(b.id, 'archive'))).toEqual(archived);
    expect(await list()).toEqual([expect.objectContaining({ state: 'archived', finished: true })]);

    const back = await ok(await act(b.id, 'unarchive'));
    expect([back.state, back.rev]).toEqual(['active', archived.rev + 1]);
    expect(await ok(await act(b.id, 'unarchive'))).toEqual(back);
  });

  it('does not archive an unfinished tournament', async () => {
    await refused(await act(b.id, 'archive'), 409, 'locked');
    expect(await get(t, b.id)).toEqual(b);
  });

  it('deletes and restores a tournament in mid-match, repeats changing nothing', async () => {
    await setStatus(t, matchByKey(b, 'rr1').id, 'live');
    const deleted = await ok(await act(b.id, 'delete'));
    expect([deleted.state, deleted.rev]).toEqual(['deleted', b.rev + 1]);
    expect(await ok(await act(b.id, 'delete'))).toEqual(deleted);
    expect(await list()).toEqual([expect.objectContaining({ state: 'deleted' })]);

    const restored = await ok(await act(b.id, 'restore'));
    expect([restored.state, restored.rev]).toEqual(['active', deleted.rev + 1]);
    expect(await ok(await act(b.id, 'restore'))).toEqual(restored);
    expect(restored.matches).toEqual(deleted.matches);
  });

  it('deletes a draft', async () => {
    const draft = await create(t);
    expect((await ok(await act(draft.id, 'delete'))).state).toBe('deleted');
  });

  it('returns a deleted archived tournament to the archive', async () => {
    await finish(b.id);
    await ok(await act(b.id, 'archive'));
    const deleted = await ok(await act(b.id, 'delete'));
    expect(deleted.state).toBe('deleted');
    await refused(await act(b.id, 'archive'), 409, 'read-only');
    await refused(await act(b.id, 'unarchive'), 409, 'read-only');
    expect(await get(t, b.id)).toEqual(deleted);
    expect((await ok(await act(b.id, 'restore'))).state).toBe('archived');
  });

  it('is for the owner only, with a strict body and a session', async () => {
    await refused(await act(b.id, 'delete', bob), 404, 'not-found');
    await refused(await act('nope', 'delete'), 404, 'not-found');
    for (const body of [{ action: 'purge' }, { action: 'delete', force: true }, {}]) {
      const res = await call(t.app, 'POST', `/api/tournaments/${b.id}/state`, { user: alice, body });
      await refused(res, 400, 'bad-request');
    }
    const anonymous = await call(t.app, 'POST', `/api/tournaments/${b.id}/state`, {
      body: { action: 'delete' },
    });
    await refused(anonymous, 401, 'unauthorized');
    expect(await get(t, b.id)).toEqual(b);
  });
});

/** `ready` puts the tournament where `send` succeeds, so only its state can refuse it. */
const WRITES: Record<
  string,
  { ready: () => Promise<void>; send: (now: OrganizerBundle) => Promise<Response> }
> = {
  saveSetup: {
    ready: async () => {},
    send: (now) => save(t, now, { ...now.setup, name: 'Tên mới' }),
  },
  makeSchedule: { ready: async () => {}, send: (now) => schedule(t, now) },
  patchMatch: { ready: async () => {}, send: (now) => patch(t, matchByKey(now, 'rr1').id, { field: 2 }) },
  newToken: {
    ready: async () => {},
    send: (now) =>
      call(t.app, 'POST', `/api/matches/${matchByKey(now, 'rr1').id}/token`, { user: alice, body: {} }),
  },
  setManual: { ready: async () => {}, send: (now) => manual(matchByKey(now, 'rr1').id, 6, 0) },
  clearManual: {
    ready: async () => {
      await ok(await manual(matchByKey(b, 'rr1').id, 6, 0));
    },
    send: (now) =>
      call(t.app, 'DELETE', `/api/matches/${matchByKey(now, 'rr1').id}/manual`, {
        user: alice,
        headers: { 'content-type': 'application/json' },
      }),
  },
  editPlays: {
    ready: () => setStatus(t, matchByKey(b, 'rr1').id, 'final'),
    send: (now) =>
      call(t.app, 'PUT', `/api/matches/${matchByKey(now, 'rr1').id}/plays`, {
        user: alice,
        body: { rev: now.rev, plays: [] },
      }),
  },
  setPicks: {
    ready: async () => {},
    send: (now) =>
      call(t.app, 'POST', `/api/tournaments/${now.id}/picks`, {
        user: alice,
        body: { order: now.setup.teams.slice(0, 2).map((team) => team.id) },
      }),
  },
};

/** Set behind the API's back: a tournament with no result yet cannot be archived through it. */
const mark = (column: 'archivedAt' | 'deletedAt') =>
  t.db
    .update(tournaments)
    .set({ [column]: new Date() })
    .where(eq(tournaments.id, b.id));

describe('a tournament that is not active', () => {
  it('has every organizer write in the table', () => {
    const writes = Object.entries(API)
      .filter(([, route]) => /^(POST|PUT|PATCH|DELETE) \/api\/(tournaments|matches)\/:id/.test(route))
      .map(([key]) => key)
      .filter((key) => key !== 'setTournamentState');
    expect(Object.keys(WRITES).sort()).toEqual(writes.sort());
  });

  describe.each([
    ['archived', 'archivedAt', 'unarchive'],
    ['deleted', 'deletedAt', 'restore'],
  ] as const)('%s', (state, column, undo) => {
    it.each(Object.keys(WRITES))('refuses %s, and allows it once undone', async (key) => {
      const { ready, send } = WRITES[key]!;
      await ready();
      await mark(column);
      const before = await get(t, b.id);
      expect(before.state).toBe(state);
      await refused(await send(before), 409, 'read-only');
      // The state is what the client has to hear about, however old its copy is.
      await refused(await send({ ...before, rev: before.rev - 1 }), 409, 'read-only');
      expect(await get(t, b.id)).toEqual(before);

      const active = await ok(await act(b.id, undo));
      expect((await send(active)).status).toBe(200);
    });

    it('can still be read by its owner and nobody else', async () => {
      await mark(column);
      const read = (path: string, user = alice) => call(t.app, 'GET', path, { user });
      expect((await ok(await read(`/api/tournaments/${b.id}`))).state).toBe(state);
      expect((await ok(await read(`/api/matches/${matchByKey(b, 'rr1').id}`))).state).toBe(state);
      expect(await list()).toEqual([expect.objectContaining({ id: b.id, state })]);
      await refused(await read(`/api/tournaments/${b.id}`, bob), 404, 'not-found');
      const saved = await save(t, b, fill(b.setup), bob);
      await refused(saved, 404, 'not-found');
    });
  });
});

describe('the view link', () => {
  const view = (etag?: string) =>
    call(t.app, 'GET', `/api/public/${b.viewSlug}`, {
      headers: etag ? { 'if-none-match': etag } : {},
    });

  it('works when archived, without saying so', async () => {
    await finish(b.id);
    await ok(await act(b.id, 'archive'));
    const res = await view();
    expect(res.status).toBe(200);
    expect(await res.json()).not.toHaveProperty('state');
  });

  it('is like an unknown one while deleted, and works again after restore', async () => {
    await ok(await act(b.id, 'delete'));
    const deleted = await get(t, b.id);
    for (const etag of [undefined, `"${deleted.rev}"`, '*']) {
      const res = await view(etag);
      expect(res.headers.get('cache-control')).toBe('no-store');
      expect(res.headers.get('etag')).toBeNull();
      await refused(res, 404, 'not-found');
    }
    await ok(await act(b.id, 'restore'));
    expect((await view(`"${deleted.rev}"`)).status).toBe(200);
  });
});
