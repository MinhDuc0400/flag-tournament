import { eq } from 'drizzle-orm';
import { expect } from 'vitest';
import type { OrganizerBundle, SessionUser } from '@/api/contract';
import type { Setup } from '@/domain/setup';
import type { MatchStatus, Play } from '@/domain/types';
import { matches, plays } from '../../db/schema';
import { call } from '../../test/client';
import type { TestApp } from '../../test/client';

export const alice: SessionUser = { id: 'u1', name: 'Đức', email: 'a@b.test' };
export const bob: SessionUser = { id: 'u2', name: 'Bình', email: 'b@b.test' };

export async function ok(res: Response): Promise<OrganizerBundle> {
  expect(res.status).toBe(200);
  return (await res.json()) as OrganizerBundle;
}

export const create = async (t: TestApp, user = alice): Promise<OrganizerBundle> =>
  ok(await call(t.app, 'POST', '/api/tournaments', { user, body: {} }));

export const get = async (t: TestApp, id: string): Promise<OrganizerBundle> =>
  ok(await call(t.app, 'GET', `/api/tournaments/${id}`, { user: alice }));

export const save = (t: TestApp, b: { id: string; rev: number }, setup: unknown, user = alice) =>
  call(t.app, 'PUT', `/api/tournaments/${b.id}/setup`, { user, body: { rev: b.rev, setup } });

export const schedule = (t: TestApp, b: { id: string; rev: number }, user = alice) =>
  call(t.app, 'POST', `/api/tournaments/${b.id}/schedule`, { user, body: { rev: b.rev } });

export const patch = (t: TestApp, matchId: string, body: unknown, user = alice) =>
  call(t.app, 'PATCH', `/api/matches/${matchId}`, { user, body });

/** A draft that passes `validateSetup`; `prefix` keeps ids apart between tournaments. */
export function fill(setup: Setup, prefix = 'a'): Setup {
  return {
    ...setup,
    name: 'Giải mùa đông',
    teams: setup.teams.map((team, i) => ({
      ...team,
      name: `Đội ${i + 1}`,
      players: Array.from({ length: 5 }, (_, n) => ({
        id: `${prefix}-p${i}-${n}`,
        personId: null,
        name: `Cầu thủ ${i}${n}`,
        jersey: String(n + 1),
        isQb: n === 0,
      })),
    })),
    referees: [
      { id: `${prefix}-ref1`, name: 'Trọng tài 1' },
      { id: `${prefix}-ref2`, name: 'Trọng tài 2' },
    ],
  };
}

export async function scheduled(t: TestApp): Promise<OrganizerBundle> {
  const b = await create(t);
  const saved = await ok(await save(t, b, fill(b.setup)));
  return ok(await schedule(t, saved));
}

export async function setStatus(t: TestApp, matchId: string, status: MatchStatus): Promise<void> {
  await t.db.update(matches).set({ status }).where(eq(matches.id, matchId));
}

export async function addPlay(t: TestApp, matchId: string, id: string, data: Play): Promise<void> {
  await t.db.insert(plays).values({ matchId, id, ord: 1, deleted: false, data });
}
