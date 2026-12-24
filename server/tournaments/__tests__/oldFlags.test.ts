/** Rows written before `incomplete` had its own flag are read in the new shape, and never rewritten. */
import { eq } from 'drizzle-orm';
import { beforeEach, describe, expect, it } from 'vitest';
import type { Bundle, TournamentList } from '@/api/contract';
import { LEVELS } from '@/domain/statLevels';
import type { LiveState, StatFlags } from '@/domain/types';
import { matches, tournaments } from '../../db/schema';
import {
  body,
  claim,
  live,
  matchByKey,
  peek,
  push,
  pushed,
  snapshot,
  tokenOf,
} from '../../score/__tests__/helpers';
import { call, createTestApp } from '../../test/client';
import type { TestApp } from '../../test/client';
import { alice, get, scheduled } from './helpers';

/** The shape the old version stored. */
const old = ({ incomplete: _, ...flags }: StatFlags) => flags as StatFlags;
const oldLive: LiveState = { ...live, stats: old(LEVELS.light) };

let t: TestApp;
let id: string;
let slug: string;
let token: string;
let rr1: string;
let rr2: string;

beforeEach(async () => {
  t = await createTestApp();
  const b = await scheduled(t);
  ({ id, viewSlug: slug } = b);
  token = tokenOf(b, 'rr2');
  rr1 = matchByKey(b, 'rr1').id;
  rr2 = matchByKey(b, 'rr2').id;
  const [row] = await t.db.select().from(tournaments).where(eq(tournaments.id, id));
  await t.db
    .update(tournaments)
    .set({ config: { ...row!.config, stats: old(LEVELS.light) } })
    .where(eq(tournaments.id, id));
  await t.db
    .update(matches)
    .set({ statsOverride: old(LEVELS.full) })
    .where(eq(matches.id, rr1));
  expect((await claim(t, token, 'A')).status).toBe(200);
  await t.db.update(matches).set({ status: 'live', live: oldLive }).where(eq(matches.id, rr2));
});

const revision = async () => (await get(t, id)).rev;
const statsOf = (b: Bundle) => [
  b.setup.stats,
  b.matches.find((m) => m.id === rr1)!.statsOverride,
  b.matches.find((m) => m.id === rr2)!.live!.stats,
];
const upgraded = [LEVELS.light, LEVELS.full, LEVELS.light];

describe('old stat flags in the database', () => {
  it('reach the organizer, the view page and the scorer in the new shape', async () => {
    expect(statsOf(await get(t, id))).toStrictEqual(upgraded);
    const shown = await call(t.app, 'GET', `/api/public/${slug}`);
    expect(statsOf((await shown.json()) as Bundle)).toStrictEqual(upgraded);
    const scorer = await snapshot(await peek(t, token, 'A'));
    expect(scorer.ctx.defaults.stats).toStrictEqual(LEVELS.light);
    expect(scorer.live!.stats).toStrictEqual(LEVELS.light);
    const list = await call(t.app, 'GET', '/api/tournaments', { user: alice });
    expect(list.status).toBe(200);
    expect(((await list.json()) as TournamentList).items.map((item) => item.id)).toEqual([id]);
  });

  it.each([
    ['old', oldLive],
    ['new', { ...live, stats: LEVELS.light }],
  ])('an unchanged heartbeat in the %s shape leaves the revision alone', async (_, sent) => {
    const before = await revision();
    await pushed(await push(t, token, body({ live: sent })));
    expect(await revision()).toBe(before);
    const [row] = await t.db.select().from(matches).where(eq(matches.id, rr2));
    expect(row!.live).toStrictEqual(oldLive);
  });
});
