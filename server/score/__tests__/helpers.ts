import { expect } from 'vitest';
import type { OrganizerBundle, PushBody, PushOk, ScoreSnapshot } from '@/api/contract';
import { LEVELS } from '@/domain/statLevels';
import { DEFAULT_CLOCK, newPeriod } from '@/domain/clock';
import type { LiveState, MatchStatus, Play, PlayRow, Side } from '@/domain/types';
import { call } from '../../test/client';
import type { TestApp } from '../../test/client';

export const live: LiveState = {
  first: 'home',
  startQb: { home: null, away: null },
  stats: LEVELS.basic,
  clock: DEFAULT_CLOCK,
  clockState: newPeriod(DEFAULT_CLOCK),
  breakUntil: null,
};

export const td = (side: Side = 'home', r: string | null = null): Play => ({
  type: 'td',
  side,
  period: 1,
  r,
  passer: null,
});

export const row = (id: string, data: Play = td(), ord = 1, deleted = false): PlayRow => ({
  id,
  ord,
  deleted,
  data,
});

export const peek = (t: TestApp, token: string, writerId?: string) =>
  call(t.app, 'GET', `/api/score/${token}${writerId ? `?w=${writerId}` : ''}`);

export const claim = (t: TestApp, token: string, writerId: string, force = false) =>
  call(t.app, 'POST', `/api/score/${token}/claim`, { body: { writerId, force } });

let pushes = 0;
export function body(over: Partial<PushBody> = {}): PushBody {
  pushes += 1;
  return { writerId: 'A', pushId: `push-${pushes}`, seq: pushes, status: 'live', live, plays: [], ...over };
}

export const push = (t: TestApp, token: string, b: PushBody) =>
  call(t.app, 'POST', `/api/score/${token}/push`, { body: b });

export async function snapshot(res: Response): Promise<ScoreSnapshot> {
  expect(res.status).toBe(200);
  return (await res.json()) as ScoreSnapshot;
}

export async function pushed(res: Response): Promise<PushOk> {
  expect(res.status).toBe(200);
  return (await res.json()) as PushOk;
}

export async function refused(res: Response, status: number, error: string): Promise<void> {
  expect([res.status, await res.json()]).toEqual([status, expect.objectContaining({ error })]);
}

export const matchByKey = (b: OrganizerBundle, key: string) => b.matches.find((m) => m.key === key)!;
export const tokenOf = (b: OrganizerBundle, key: string) => b.tokens[matchByKey(b, key).id]!;

/** Claims the match for writer `A` and pushes once with the given status. */
export async function play(
  t: TestApp,
  token: string,
  status: MatchStatus,
  plays: PlayRow[],
): Promise<Response> {
  expect((await claim(t, token, 'A', true)).status).toBe(200);
  return push(t, token, body({ status, plays }));
}
