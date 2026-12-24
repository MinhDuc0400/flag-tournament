/** The read-only page's view of a tournament, found by its view link. No session. */
import { eq } from 'drizzle-orm';
import type { Bundle, MatchView, OrganizerBundle } from '@/api/contract';
import type { Setup } from '@/domain/setup';
import type { Db } from '../db/client';
import { tournaments } from '../db/schema';
import { errorResponse, json } from '../http/respond';
import { loadBundle, SNAPSHOT } from './bundle';

/** Short shared caching: with the page's 10 s polling, what viewers see stays under 15 s old. */
const CACHE_CONTROL = 'public, max-age=0, s-maxage=3';

// Everything below is picked field by field: what is added to the organizer's bundle stays private
// until it is listed here.

function publicSetup(setup: Setup): Setup {
  return {
    name: setup.name,
    date: setup.date,
    format: setup.format,
    thirdPlace: setup.thirdPlace,
    fields: setup.fields,
    startTime: setup.startTime,
    slotMin: setup.slotMin,
    clock: setup.clock,
    refsPerMatch: setup.refsPerMatch,
    stats: setup.stats,
    standingPoints: setup.standingPoints,
    mvp: setup.mvp,
    teams: setup.teams.map((team) => ({
      id: team.id,
      name: team.name,
      color: team.color,
      players: team.players.map((p) => ({
        id: p.id,
        // Shared across the owner's tournaments, so never shown.
        personId: null,
        name: p.name,
        jersey: p.jersey,
        isQb: p.isQb,
      })),
    })),
    referees: setup.referees.map((r) => ({ id: r.id, name: r.name })),
  };
}

function publicMatch(m: MatchView): MatchView {
  return {
    id: m.id,
    key: m.key,
    stage: m.stage,
    round: m.round,
    field: m.field,
    ord: m.ord,
    startTime: m.startTime,
    home: m.home,
    away: m.away,
    homeId: m.homeId,
    awayId: m.awayId,
    refMainId: m.refMainId,
    refSideId: m.refSideId,
    status: m.status,
    statsOverride: m.statsOverride,
    clockOverride: m.clockOverride,
    live: m.live,
    manual: m.manual,
    plays: m.plays.map((p) => ({ id: p.id, ord: p.ord, deleted: p.deleted, data: p.data })),
    lastPushAt: m.lastPushAt,
  };
}

function toPublic(bundle: OrganizerBundle): Bundle {
  return {
    id: bundle.id,
    rev: bundle.rev,
    setup: publicSetup(bundle.setup),
    picks: bundle.picks,
    matches: bundle.matches.map(publicMatch),
  };
}

/** Weak comparison, as `If-None-Match` asks: a CDN may have turned our tag into `W/"…"`. */
function alreadyHas(ifNoneMatch: string | null, etag: string): boolean {
  return (ifNoneMatch ?? '').split(',').some((part) => {
    const tag = part.trim();
    return tag === '*' || tag.replace(/^W\//, '') === etag;
  });
}

function notFound(): Response {
  const res = errorResponse('not-found');
  res.headers.set('cache-control', 'no-store');
  return res;
}

/**
 * Answers 304 from the tournament row alone. The row and the rest are read in one snapshot, so the
 * ETag always matches the body it labels.
 */
export function publicBundle(db: Db, slug: string, ifNoneMatch: string | null): Promise<Response> {
  return db.transaction(async (tx) => {
    // Postgres rejects U+0000, and no slug contains it.
    if (!slug || slug.includes('\u0000')) return notFound();
    const [row] = await tx.select().from(tournaments).where(eq(tournaments.viewSlug, slug));
    // A deleted tournament looks like no tournament, whatever the caller has cached.
    if (!row || row.deletedAt) return notFound();
    // `v2`: the body changed shape at the same revision (`incomplete`), so earlier tags must not match.
    const etag = `"v2-${row.rev}"`;
    const headers = { etag, 'cache-control': CACHE_CONTROL };
    if (alreadyHas(ifNoneMatch, etag)) return new Response(null, { status: 304, headers });
    return json(toPublic(await loadBundle(tx, row)), 200, headers);
  }, SNAPSHOT);
}
