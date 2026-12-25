/** Finding a match by its scorer link, what that device may see, and taking the right to write. */
import { eq } from 'drizzle-orm';
import type { OrganizerBundle, ScoreContext, ScorePeek, ScoreSnapshot, ScoreTeam } from '@/api/contract';
import { effectiveClock, effectiveFlags, matchLabel, type MatchView } from '@/domain/bundle';
import type { ID } from '@/domain/types';
import type { Db } from '../db/client';
import { matches, tournaments } from '../db/schema';
import { errorResponse, json } from '../http/respond';
import { bundleById } from '../tournaments/bundle';
import { touch } from '../tournaments/setupRepo';

export type MatchRow = typeof matches.$inferSelect;

/** Postgres rejects U+0000, and no token contains it. */
const usable = (token: string): boolean => token.length > 0 && !token.includes('\u0000');

/**
 * The match behind a link, with its tournament locked until the transaction ends, or the response that
 * refuses the link. Organizer writes lock the tournament first too, so the two cannot deadlock, and the row
 * is read again under the lock because the link may have been replaced meanwhile.
 */
export async function lockByToken(tx: Db, token: string): Promise<MatchRow | Response> {
  if (!usable(token)) return errorResponse('not-found');
  const byToken = eq(matches.scorerToken, token);
  const [found] = await tx.select({ tournamentId: matches.tournamentId }).from(matches).where(byToken);
  if (!found) return errorResponse('not-found');
  const [tournament] = await tx
    .select({ deletedAt: tournaments.deletedAt })
    .from(tournaments)
    .where(eq(tournaments.id, found.tournamentId))
    .for('update');
  const [match] = await tx.select().from(matches).where(byToken).for('update');
  if (!match) return errorResponse('not-found');
  return tournament?.deletedAt ? errorResponse('gone') : match;
}

export function viewOf(bundle: OrganizerBundle, matchId: ID): MatchView {
  const view = bundle.matches.find((m) => m.id === matchId);
  if (!view) throw new Error(`match ${matchId} not in its tournament`);
  return view;
}

/** Only what the scorer needs: fields are picked one by one so nothing private slips in. */
export function contextOf(bundle: OrganizerBundle, match: MatchView): ScoreContext {
  const team = (id: ID | null): ScoreTeam | null => {
    const found = bundle.setup.teams.find((t) => t.id === id);
    if (!found) return null;
    return {
      id: found.id,
      name: found.name,
      color: found.color,
      players: found.players.map(({ id: playerId, name, jersey, isQb }) => ({
        id: playerId,
        name,
        jersey,
        isQb,
      })),
    };
  };
  const referee = (id: ID | null): string | null =>
    bundle.setup.referees.find((r) => r.id === id)?.name ?? null;
  const beforeStart = { ...match, live: null };
  return {
    tournamentName: bundle.setup.name,
    matchId: match.id,
    label: matchLabel(match),
    stage: match.stage,
    field: match.field,
    startTime: match.startTime,
    home: team(match.homeId),
    away: team(match.awayId),
    refMain: referee(match.refMainId),
    refSide: referee(match.refSideId),
    defaults: { stats: effectiveFlags(bundle, beforeStart), clock: effectiveClock(bundle, beforeStart) },
  };
}

async function snapshotOf(tx: Db, row: MatchRow): Promise<ScoreSnapshot> {
  const bundle = await bundleById(tx, row.tournamentId);
  const match = viewOf(bundle, row.id);
  const { status, live, plays, lastPushAt, manual } = match;
  return { ctx: contextOf(bundle, match), status, live, plays, lastPushAt, manual };
}

/** Read only, in one snapshot. */
export function peek(db: Db, token: string, writerId: string | null): Promise<Response> {
  return db.transaction(
    async (tx) => {
      if (!usable(token)) return errorResponse('not-found');
      const [found] = await tx
        .select({ match: matches, deletedAt: tournaments.deletedAt })
        .from(matches)
        .innerJoin(tournaments, eq(matches.tournamentId, tournaments.id))
        .where(eq(matches.scorerToken, token));
      if (!found) return errorResponse('not-found');
      if (found.deletedAt) return errorResponse('gone');
      const row = found.match;
      const writer = row.writerId === null ? 'none' : row.writerId === writerId ? 'you' : 'other';
      const body: ScorePeek = { ...(await snapshotOf(tx, row)), writer };
      return json(body);
    },
    { isolationLevel: 'repeatable read', accessMode: 'read only' },
  );
}

/** One device writes at a time; `force` takes over from the one that holds the match. */
export function claim(db: Db, token: string, writerId: ID, force: boolean): Promise<Response> {
  return db.transaction(async (tx) => {
    const row = await lockByToken(tx, token);
    if (row instanceof Response) return row;
    if (row.status === 'final') return errorResponse('closed');
    if (row.writerId !== writerId) {
      if (row.writerId !== null && !force) return errorResponse('taken');
      await tx.update(matches).set({ writerId, lastPushSeq: null }).where(eq(matches.id, row.id));
      await touch(tx, row.tournamentId);
    }
    return json(await snapshotOf(tx, row));
  });
}
