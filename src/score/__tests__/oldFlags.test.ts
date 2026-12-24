// @vitest-environment node
/** Rows a device stored before `incomplete` had its own flag, against the real server app. */
import { eq } from 'drizzle-orm';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { scoreApi } from '@/api/client';
import type { OrganizerBundle } from '@/api/contract';
import { activePlays } from '@/domain/play';
import { LEVELS } from '@/domain/statLevels';
import type { LiveState, StatFlags } from '@/domain/types';
import { matches } from '../../../server/db/schema';
import { peek, snapshot, tokenOf } from '../../../server/score/__tests__/helpers';
import { scheduled } from '../../../server/tournaments/__tests__/helpers';
import { createTestApp } from '../../../server/test/client';
import type { TestApp } from '../../../server/test/client';
import { db, type LocalMatch } from '../db';
import { beginMatch, openMatch, readMatch, record } from '../matchStore';
import { flush } from '../sync';
import { liveState, td } from './fakes';

/** The shape the old version stored. */
const old = ({ incomplete: _, ...flags }: StatFlags) => flags as StatFlags;
const oldLive = (live: LiveState): LiveState => ({ ...live, stats: old(live.stats) });

/** Writes the stored match back as the old version would have left it, at its basic level (now light). */
async function age(token: string): Promise<LocalMatch> {
  const match = (await db.matches.get(token))!;
  const { ctx, live, pending } = match;
  const aged: LocalMatch = {
    ...match,
    ctx: { ...ctx, defaults: { ...ctx.defaults, stats: old(LEVELS.light) } },
    live: live && oldLive(live),
    pending: pending && {
      ...pending,
      body: { ...pending.body, live: pending.body.live && oldLive(pending.body.live) },
    },
  };
  await db.matches.put(aged);
  return aged;
}

let t: TestApp;
let b: OrganizerBundle;
let token: string;
let offline = false;
let sent: string[] = [];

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
  offline = false;
  sent = [];
  vi.stubGlobal('fetch', async (path: string, init: RequestInit) => {
    if (offline) throw new TypeError('offline');
    if (path.endsWith('/push')) sent.push(init.body as string);
    return t.app(new Request(`http://localhost${path}`, init));
  });
});
afterEach(() => vi.unstubAllGlobals());

it('reads old rows in the new shape and leaves a pending push as it was', async () => {
  await openMatch(token, scoreApi);
  await beginMatch(token, liveState({ stats: LEVELS.light, startQb: { home: null, away: null } }), 0);
  offline = true;
  await record(token, td(), 0);
  await flush(token, scoreApi);
  const aged = await age(token);

  for (const match of [(await db.matches.get(token))!, (await db.matches.toArray())[0]!]) {
    expect(match.live!.stats).toStrictEqual(LEVELS.light);
    expect(match.ctx.defaults.stats).toStrictEqual(LEVELS.light);
    expect(match.pending).toStrictEqual(aged.pending);
  }
});

it('carries on an old basic match with unsent plays: every play arrives once, the level stays', async () => {
  await openMatch(token, scoreApi);
  await beginMatch(token, liveState({ stats: LEVELS.light, startQb: { home: null, away: null } }), 0);
  expect(await flush(token, scoreApi)).toBe('sent');
  const matchId = (await db.matches.get(token))!.ctx.matchId;
  const [row] = await t.db.select().from(matches).where(eq(matches.id, matchId));
  await t.db
    .update(matches)
    .set({ live: oldLive(row!.live!) })
    .where(eq(matches.id, matchId));

  offline = true;
  await record(token, td(), 0);
  await flush(token, scoreApi);
  const { pending } = await age(token);
  expect(pending!.body.live!.stats).not.toHaveProperty('incomplete');

  offline = false;
  sent = [];
  expect(await openMatch(token, scoreApi)).toBe('write');
  await record(token, td(), 0);
  expect(await flush(token, scoreApi)).toBe('more');
  expect(JSON.parse(sent[0]!)).toStrictEqual(pending!.body);
  expect(await flush(token, scoreApi)).toBe('sent');

  const server = await snapshot(await peek(t, token));
  expect(activePlays(server.plays)).toHaveLength(2);
  expect(server.live!.stats).toStrictEqual(LEVELS.light);
  const local = (await readMatch(token))!;
  expect([local.unsent, local.matchUnsent, local.orphans]).toEqual([0, false, []]);
  expect(local.match.live!.stats).toStrictEqual(LEVELS.light);
});
