/** Schedule, per-match edits and scorer tokens. Callers hold the tournament lock and `touch` it. */
import { and, eq } from 'drizzle-orm';
import { nanoid } from 'nanoid';
import type { PatchMatchBody } from '@/api/contract';
import { resolvePairings } from '@/domain/bracket';
import { bracketOf, tableOf } from '@/domain/bundle';
import { buildSchedule, type SlotRef } from '@/domain/schedule';
import type { Setup } from '@/domain/setup';
import { normalizeFlags } from '@/domain/statLevels';
import type { ID } from '@/domain/types';
import type { Db } from '../db/client';
import { matches } from '../db/schema';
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
    .set({ scorerToken: newScorerToken(), writerId: null })
    .where(and(eq(matches.id, matchId), eq(matches.tournamentId, tournamentId)));
}
