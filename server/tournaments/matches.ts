/** Schedule, per-match edits, plays and scorer tokens. Callers hold the tournament lock and `touch` it. */
import { isDeepStrictEqual } from 'node:util';
import { and, eq, sql } from 'drizzle-orm';
import { nanoid } from 'nanoid';
import type { MatchView, OrganizerBundle, PatchMatchBody, UnknownPlayers } from '@/api/contract';
import { resolvePairings } from '@/domain/bracket';
import { bracketOf, tableOf } from '@/domain/bundle';
import { buildSchedule, type SlotRef } from '@/domain/schedule';
import type { Setup } from '@/domain/setup';
import { normalizeFlags } from '@/domain/statLevels';
import type { ID, Play, PlayRow, Who } from '@/domain/types';
import type { Db } from '../db/client';
import { matches, plays } from '../db/schema';
import { errorResponse } from '../http/respond';
import { bundleById } from './bundle';

const TOKEN_LENGTH = 32;
const newScorerToken = (): string => nanoid(TOKEN_LENGTH);

const teamOf = (slot: SlotRef): ID | null => (slot.kind === 'team' ? slot.teamId : null);

export async function replaceSchedule(tx: Db, tournamentId: ID, setup: Setup): Promise<void> {
  await tx.delete(matches).where(eq(matches.tournamentId, tournamentId));
  await tx.insert(matches).values(
    buildSchedule(setup).map((seed) => ({
      ...seed,
      id: nanoid(),
      tournamentId,
      homeId: teamOf(seed.home),
      awayId: teamOf(seed.away),
      scorerToken: newScorerToken(),
    })),
  );
}

/** Puts the right teams into the matches that have not started. */
export async function refreshPairings(tx: Db, tournamentId: ID): Promise<void> {
  const bundle = await bundleById(tx, tournamentId);
  const known = new Set(bundle.setup.teams.map((team) => team.id));
  // A 'team' slot can still name a team the setup has since dropped.
  const keep = (id: ID | null): ID | null => (id !== null && known.has(id) ? id : null);
  for (const { id, homeId, awayId } of resolvePairings(bracketOf(bundle), tableOf(bundle))) {
    await tx
      .update(matches)
      .set({ homeId: keep(homeId), awayId: keep(awayId) })
      .where(and(eq(matches.id, id), eq(matches.tournamentId, tournamentId)));
  }
}

export async function updateMatch(
  tx: Db,
  tournamentId: ID,
  matchId: ID,
  body: PatchMatchBody,
): Promise<void> {
  if (Object.keys(body).length === 0) return;
  const { statsOverride } = body;
  await tx
    .update(matches)
    .set({ ...body, ...(statsOverride && { statsOverride: normalizeFlags(statsOverride) }) })
    .where(and(eq(matches.id, matchId), eq(matches.tournamentId, tournamentId)));
}

/** A new link for the match; whoever was scoring loses the right to write. */
export async function replaceToken(tx: Db, tournamentId: ID, matchId: ID): Promise<void> {
  await tx
    .update(matches)
    .set({ scorerToken: newScorerToken(), writerId: null, lastPushSeq: null })
    .where(and(eq(matches.id, matchId), eq(matches.tournamentId, tournamentId)));
}

/** Ids of everyone on the rosters of the match's two teams. */
export function playersOfMatch(
  bundle: OrganizerBundle,
  match: Pick<MatchView, 'homeId' | 'awayId'>,
): Set<ID> {
  return new Set(
    bundle.setup.teams
      .filter((team) => team.id === match.homeId || team.id === match.awayId)
      .flatMap((team) => team.players.map((p) => p.id)),
  );
}

function namedPlayers(play: Play): ID[] {
  const { r, d, passer } = play as Partial<Record<'r' | 'd' | 'passer', Who | 'out' | 'none'>>;
  return [r, d, passer].filter((who): who is ID => who != null && who !== 'out' && who !== 'none');
}

export const repeatsId = (rows: PlayRow[]): boolean =>
  new Set(rows.map((row) => row.id)).size !== rows.length;

/**
 * Who `incoming` names that is on neither team of the match, looking at new or changed plays only: a play
 * stored earlier stays valid even if its player has left.
 */
export function unknownPlayers(stored: PlayRow[], incoming: PlayRow[], players: Set<ID>): ID[] {
  const before = new Map(stored.map((row) => [row.id, row.data]));
  const named = incoming
    .filter((row) => !isDeepStrictEqual(before.get(row.id), row.data))
    .flatMap((row) => namedPlayers(row.data));
  return [...new Set(named.filter((id) => !players.has(id)))];
}

export function unknownPlayersResponse(ids: ID[]): Response {
  const details: UnknownPlayers = { unknownPlayers: ids };
  return errorResponse('invalid', undefined, details);
}

/** Adds the rows, overwriting those with the same id. Ids must not repeat. */
export async function upsertPlays(tx: Db, matchId: ID, rows: PlayRow[]): Promise<void> {
  if (rows.length === 0) return;
  await tx
    .insert(plays)
    .values(rows.map((row) => ({ ...row, matchId })))
    .onConflictDoUpdate({
      target: [plays.matchId, plays.id],
      set: { ord: sql`excluded.ord`, deleted: sql`excluded.deleted`, data: sql`excluded.data` },
    });
}

export async function replacePlays(tx: Db, matchId: ID, rows: PlayRow[]): Promise<void> {
  await tx.delete(plays).where(eq(plays.matchId, matchId));
  await upsertPlays(tx, matchId, rows);
}
