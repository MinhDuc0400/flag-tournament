/** Organizer API. Someone else's tournament or match is indistinguishable from a missing one. */
import { and, asc, desc, eq, inArray } from 'drizzle-orm';
import type { z } from 'zod';
import {
  EditPlaysBodySchema,
  EmptyBodySchema,
  MakeScheduleBodySchema,
  ManualBodySchema,
  PatchMatchBodySchema,
  PicksBodySchema,
  SaveSetupBodySchema,
  SetStateBodySchema,
  type PeopleList,
  type SessionUser,
  type TournamentAction,
  type TournamentList,
} from '@/api/contract';
import { matchScore, usedPlayers } from '@/domain/bundle';
import { lockedChanges, validateSetup, type Setup } from '@/domain/setup';
import type { ID } from '@/domain/types';
import type { Db } from '../db/client';
import { matches, people, plays, referees, teams, tournaments } from '../db/schema';
import { registerRoutes, type Handler, type HandlerCtx } from '../http/app';
import { requireUser } from '../http/guards';
import { errorResponse, json } from '../http/respond';
import {
  bundleById,
  isFinished,
  loadBundle,
  loadBundles,
  SNAPSHOT,
  stateOf,
  type TournamentRow,
} from './bundle';
import {
  playersOfMatch,
  refreshPairings,
  repeatsId,
  replacePlays,
  replaceSchedule,
  replaceToken,
  unknownPlayers,
  unknownPlayersResponse,
  updateMatch,
} from './matches';
import { publicBundle } from './publicBundle';
import { idsAllowed, insertTournament, lockTournament, touch, writeSetup } from './setupRepo';

type Authed = HandlerCtx & { user: SessionUser };

function signedIn(handler: (ctx: Authed) => Promise<Response>): Handler {
  return async (ctx) => {
    const user = requireUser(ctx.user);
    return user instanceof Response ? user : handler({ ...ctx, user });
  };
}

async function parseBody<T>(req: Request, schema: z.ZodType<T>): Promise<T | Response> {
  const parsed = schema.safeParse(await req.json().catch(() => undefined));
  return parsed.success ? parsed.data : errorResponse('bad-request');
}

/** Postgres rejects U+0000, and no id contains it. */
const paramId = (params: Record<string, string>): string | null => {
  const id = params.id ?? '';
  return id && !id.includes('\u0000') ? id : null;
};

/**
 * Runs `change` with the tournament locked, then bumps the revision and returns the new bundle.
 * A response from `change` (an error) is returned instead; it must come before any write. An archived or
 * deleted tournament is refused before `change` sees it.
 */
async function write(
  db: Db,
  tournamentId: ID,
  ownerId: ID,
  change: (tx: Db, row: TournamentRow) => Promise<Response | void>,
): Promise<Response> {
  return db.transaction(async (tx) => {
    const row = await lockTournament(tx, tournamentId, ownerId);
    if (!row) return errorResponse('not-found');
    if (stateOf(row) !== 'active') return errorResponse('read-only');
    const refused = await change(tx, row);
    if (refused) return refused;
    await touch(tx, row.id);
    return json(await bundleById(tx, row.id));
  });
}

/** `write` for a route keyed by match id. */
async function writeMatch(
  db: Db,
  matchId: ID | null,
  ownerId: ID,
  change: (tx: Db, match: typeof matches.$inferSelect) => Promise<Response | void>,
): Promise<Response> {
  if (!matchId) return errorResponse('not-found');
  const byId = eq(matches.id, matchId);
  const [found] = await db.select({ tournamentId: matches.tournamentId }).from(matches).where(byId);
  if (!found) return errorResponse('not-found');
  return write(db, found.tournamentId, ownerId, async (tx) => {
    // Read again under the lock: a new schedule may have replaced the match.
    const [match] = await tx.select().from(matches).where(byId);
    return match ? change(tx, match) : errorResponse('not-found');
  });
}

const started = (list: { status: string }[]): boolean => list.some((m) => m.status !== 'scheduled');

type StateChange = Partial<Pick<TournamentRow, 'archivedAt' | 'deletedAt'>>;

/** What `action` changes, null if it is in effect already, or why it is refused. */
async function stateChange(
  tx: Db,
  row: TournamentRow,
  action: TournamentAction,
  now: Date,
): Promise<StateChange | Response | null> {
  if (action === 'delete') return row.deletedAt ? null : { deletedAt: now };
  if (action === 'restore') return row.deletedAt ? { deletedAt: null } : null;
  if (row.deletedAt) return errorResponse('read-only');
  if (action === 'unarchive') return row.archivedAt ? { archivedAt: null } : null;
  if (row.archivedAt) return null;
  return isFinished(await loadBundle(tx, row)) ? { archivedAt: now } : errorResponse('locked');
}

registerRoutes({
  listTournaments: signedIn(async ({ deps, user }) =>
    deps.db.transaction(async (tx) => {
      const rows = await tx
        .select()
        .from(tournaments)
        .where(eq(tournaments.ownerId, user.id))
        .orderBy(desc(tournaments.createdAt));
      const bundles = await loadBundles(tx, rows);
      const body: TournamentList = {
        items: bundles.map((b) => ({
          id: b.id,
          name: b.setup.name,
          date: b.setup.date,
          started: started(b.matches),
          scheduled: b.matches.length > 0,
          finished: isFinished(b),
          state: b.state,
        })),
      };
      return json(body);
    }, SNAPSHOT),
  ),

  createTournament: signedIn(async ({ req, deps, user }) => {
    const input = await parseBody(req, EmptyBodySchema);
    if (input instanceof Response) return input;
    return deps.db.transaction(async (tx) => {
      const row = await insertTournament(tx, user.id, deps.now());
      return json(await loadBundle(tx, row));
    });
  }),

  getTournament: signedIn(async ({ params, deps, user }) => {
    const id = paramId(params);
    if (!id) return errorResponse('not-found');
    return deps.db.transaction(async (tx) => {
      const [row] = await tx.select().from(tournaments).where(eq(tournaments.id, id));
      if (!row || row.ownerId !== user.id) return errorResponse('not-found');
      return json(await loadBundle(tx, row));
    }, SNAPSHOT);
  }),

  setTournamentState: signedIn(async ({ req, params, deps, user }) => {
    const id = paramId(params);
    if (!id) return errorResponse('not-found');
    const input = await parseBody(req, SetStateBodySchema);
    if (input instanceof Response) return input;
    return deps.db.transaction(async (tx) => {
      const row = await lockTournament(tx, id, user.id);
      if (!row) return errorResponse('not-found');
      const change = await stateChange(tx, row, input.action, deps.now());
      if (change instanceof Response) return change;
      if (change) {
        await tx.update(tournaments).set(change).where(eq(tournaments.id, row.id));
        await touch(tx, row.id);
      }
      return json(await bundleById(tx, row.id));
    });
  }),

  getMatch: signedIn(async ({ params, deps, user }) => {
    const id = paramId(params);
    if (!id) return errorResponse('not-found');
    return deps.db.transaction(async (tx) => {
      const [found] = await tx
        .select({ tournament: tournaments })
        .from(matches)
        .innerJoin(tournaments, eq(matches.tournamentId, tournaments.id))
        .where(and(eq(matches.id, id), eq(tournaments.ownerId, user.id)));
      return found ? json(await loadBundle(tx, found.tournament)) : errorResponse('not-found');
    }, SNAPSHOT);
  }),

  saveSetup: signedIn(async ({ req, params, deps, user }) => {
    const id = paramId(params);
    if (!id) return errorResponse('not-found');
    const input = await parseBody(req, SaveSetupBodySchema);
    if (input instanceof Response) return input;
    const next: Setup = input.setup;
    return write(deps.db, id, user.id, async (tx, row) => {
      if (row.rev !== input.rev) return errorResponse('stale');
      if (!(await idsAllowed(tx, row.id, user.id, next))) return errorResponse('invalid');
      const current = await loadBundle(tx, row);
      if (started(current.matches)) {
        const locked = lockedChanges(current.setup, next, usedPlayers(current.matches));
        if (locked.length > 0) return errorResponse('locked', undefined, locked);
      }
      await writeSetup(tx, row, current.setup, next);
      if (current.matches.length > 0) await refreshPairings(tx, row.id);
    });
  }),

  makeSchedule: signedIn(async ({ req, params, deps, user }) => {
    const id = paramId(params);
    if (!id) return errorResponse('not-found');
    const input = await parseBody(req, MakeScheduleBodySchema);
    if (input instanceof Response) return input;
    return write(deps.db, id, user.id, async (tx, row) => {
      if (row.rev !== input.rev) return errorResponse('stale');
      const current = await loadBundle(tx, row);
      if (started(current.matches)) return errorResponse('locked');
      const issues = validateSetup(current.setup);
      if (issues.length > 0) return errorResponse('invalid', undefined, issues);
      await replaceSchedule(tx, row.id, current.setup);
    });
  }),

  patchMatch: signedIn(async ({ req, params, deps, user }) => {
    const input = await parseBody(req, PatchMatchBodySchema);
    if (input instanceof Response) return input;
    return writeMatch(deps.db, paramId(params), user.id, async (tx, match) => {
      const locked = (['statsOverride', 'clockOverride'] as const).filter((key) => input[key] !== undefined);
      if (match.status !== 'scheduled' && locked.length > 0) {
        return errorResponse('locked', undefined, locked);
      }
      const refs = [input.refMainId, input.refSideId].filter((ref) => ref != null);
      for (const ref of refs) {
        const [own] = await tx
          .select({ id: referees.id })
          .from(referees)
          .where(and(eq(referees.id, ref), eq(referees.tournamentId, match.tournamentId)));
        if (!own) return errorResponse('invalid');
      }
      await updateMatch(tx, match.tournamentId, match.id, input);
    });
  }),

  newToken: signedIn(async ({ req, params, deps, user }) => {
    const input = await parseBody(req, EmptyBodySchema);
    if (input instanceof Response) return input;
    return writeMatch(deps.db, paramId(params), user.id, (tx, match) =>
      replaceToken(tx, match.tournamentId, match.id),
    );
  }),

  setManual: signedIn(async ({ req, params, deps, user }) => {
    const input = await parseBody(req, ManualBodySchema);
    if (input instanceof Response) return input;
    return writeMatch(deps.db, paramId(params), user.id, async (tx, match) => {
      if (!match.homeId || !match.awayId) return errorResponse('invalid');
      if (match.stage !== 'rr' && input.home === input.away) return errorResponse('tie');
      await tx
        .update(matches)
        .set({ manual: input, status: 'final', writerId: null, lastPushSeq: null })
        .where(eq(matches.id, match.id));
      await refreshPairings(tx, match.tournamentId);
    });
  }),

  clearManual: signedIn(async ({ params, deps, user }) =>
    writeMatch(deps.db, paramId(params), user.id, async (tx, match) => {
      if (!match.manual) return errorResponse('locked');
      const [play] = await tx
        .select({ id: plays.id })
        .from(plays)
        .where(and(eq(plays.matchId, match.id), eq(plays.deleted, false)))
        .limit(1);
      // Back to scheduled means never started: what the scorer sent before goes too.
      const reset = play
        ? { status: 'review' as const }
        : { status: 'scheduled' as const, live: null, lastPushId: null, lastPushAt: null };
      await tx
        .update(matches)
        .set({ ...reset, manual: null, writerId: null, lastPushSeq: null })
        .where(eq(matches.id, match.id));
      await refreshPairings(tx, match.tournamentId);
    }),
  ),

  editPlays: signedIn(async ({ req, params, deps, user }) => {
    const input = await parseBody(req, EditPlaysBodySchema);
    if (input instanceof Response) return input;
    return writeMatch(deps.db, paramId(params), user.id, async (tx, match) => {
      if (match.status !== 'final') return errorResponse('locked');
      const bundle = await bundleById(tx, match.tournamentId);
      if (bundle.rev !== input.rev) return errorResponse('stale');
      const view = bundle.matches.find((m) => m.id === match.id);
      if (!view) return errorResponse('not-found');
      if (repeatsId(input.plays)) return errorResponse('invalid');
      const unknown = unknownPlayers(view.plays, input.plays, playersOfMatch(bundle, view));
      if (unknown.length > 0) return unknownPlayersResponse(unknown);
      const score = matchScore({ ...view, plays: input.plays });
      if (view.stage !== 'rr' && score.home === score.away) return errorResponse('tie');
      await replacePlays(tx, match.id, input.plays);
      await refreshPairings(tx, match.tournamentId);
    });
  }),

  setPicks: signedIn(async ({ req, params, deps, user }) => {
    const id = paramId(params);
    if (!id) return errorResponse('not-found');
    const input = await parseBody(req, PicksBodySchema);
    if (input instanceof Response) return input;
    const { order } = input;
    return write(deps.db, id, user.id, async (tx, row) => {
      const distinct = new Set(order).size === order.length;
      if (!distinct || order.length < 2 || order.length > 4) return errorResponse('invalid');
      const own = await tx
        .select({ id: teams.id })
        .from(teams)
        .where(and(eq(teams.tournamentId, row.id), inArray(teams.id, order)));
      if (own.length !== order.length) return errorResponse('invalid');
      const others = row.picks.filter(
        (pick) => pick.length !== order.length || !pick.every((teamId) => order.includes(teamId)),
      );
      await tx
        .update(tournaments)
        .set({ picks: [...others, order] })
        .where(eq(tournaments.id, row.id));
      await refreshPairings(tx, row.id);
    });
  }),

  publicBundle: ({ req, params, deps }) =>
    publicBundle(deps.db, params.slug ?? '', req.headers.get('if-none-match')),

  listPeople: signedIn(async ({ deps, user }) => {
    const items = await deps.db
      .select({ id: people.id, name: people.name })
      .from(people)
      .where(eq(people.ownerId, user.id))
      .orderBy(asc(people.name), asc(people.id));
    const body: PeopleList = { items };
    return json(body);
  }),
});
