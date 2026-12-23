/** Taking the plays a scorer's device sends, up to and including the end of the match. */
import { isDeepStrictEqual } from 'node:util';
import { eq } from 'drizzle-orm';
import { MAX_PLAYS, PushBodySchema, PushEnvelopeSchema, type PushOk } from '@/api/contract';
import { activePlays, canConfirm } from '@/domain/play';
import { normalizeFlags } from '@/domain/statLevels';
import type { LiveState, PlayRow } from '@/domain/types';
import type { Db } from '../db/client';
import { matches } from '../db/schema';
import { errorResponse, json } from '../http/respond';
import { bundleById } from '../tournaments/bundle';
import {
  playersOfMatch,
  refreshPairings,
  repeatsId,
  unknownPlayers,
  unknownPlayersResponse,
  upsertPlays,
} from '../tournaments/matches';
import { touch } from '../tournaments/setupRepo';
import { contextOf, lockByToken, viewOf } from './claim';

const normalized = (live: LiveState | null): LiveState | null =>
  live && { ...live, stats: normalizeFlags(live.stats) };

/** Starting quarterbacks that were not already stored and are on neither roster. */
function unknownStartQbs(stored: LiveState | null, next: LiveState | null, players: Set<string>): string[] {
  return (['home', 'away'] as const).flatMap((side) => {
    const qb = next?.startQb[side] ?? null;
    return qb === null || qb === stored?.startQb[side] || players.has(qb) ? [] : [qb];
  });
}

export function push(db: Db, token: string, input: unknown, now: Date): Promise<Response> {
  return db.transaction(async (tx) => {
    const row = await lockByToken(tx, token);
    if (!row) return errorResponse('not-found');

    // Who may write comes before whether the content is acceptable.
    const envelope = PushEnvelopeSchema.safeParse(input);
    if (!envelope.success) return errorResponse('invalid');
    const { writerId, pushId } = envelope.data;
    const replay = pushId === row.lastPushId;
    if (!replay) {
      if (row.status === 'final') return errorResponse('closed');
      if (row.writerId !== writerId) return errorResponse('taken');
    }

    const bundle = await bundleById(tx, row.tournamentId);
    const match = viewOf(bundle, row.id);
    const ok: PushOk = { ctx: contextOf(bundle, match) };
    if (replay) return json(ok);

    const parsed = PushBodySchema.safeParse(input);
    if (!parsed.success) return errorResponse('invalid');
    const { seq, status, plays } = parsed.data;
    // Older than what is stored: a request that was given up on and arrived late.
    if (row.lastPushSeq !== null && seq <= row.lastPushSeq) return json(ok);
    const live = normalized(parsed.data.live);

    // Heartbeat: nothing to store, so the revision and every cached bundle stay as they are.
    if (plays.length === 0 && status === match.status && isDeepStrictEqual(live, match.live)) {
      return json(ok);
    }

    const merged = new Map<string, PlayRow>(match.plays.map((play) => [play.id, play]));
    for (const play of plays) merged.set(play.id, play);
    const active = activePlays([...merged.values()]);

    if (status === 'scheduled') {
      // A started match stays started, and a match with plays has started.
      if (match.status !== 'scheduled' || active.length > 0) return errorResponse('invalid');
    } else if (!ok.ctx.home || !ok.ctx.away || !live) {
      return errorResponse('invalid');
    }
    const players = playersOfMatch(bundle, match);
    if (merged.size > MAX_PLAYS || repeatsId(plays)) return errorResponse('invalid');
    const unknown = [
      ...new Set([
        ...unknownPlayers(match.plays, plays, players),
        ...unknownStartQbs(match.live, live, players),
      ]),
    ];
    if (unknown.length > 0) return unknownPlayersResponse(unknown);
    if (status === 'final' && !canConfirm(match.stage, active)) return errorResponse('tie');

    await upsertPlays(tx, row.id, plays);
    await tx
      .update(matches)
      .set({ status, live, lastPushId: pushId, lastPushSeq: seq, lastPushAt: now })
      .where(eq(matches.id, row.id));
    if (status === 'final') await refreshPairings(tx, row.tournamentId);
    await touch(tx, row.tournamentId);
    return json(ok);
  });
}
