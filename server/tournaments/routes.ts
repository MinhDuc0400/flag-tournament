/** Organizer API. Someone else's tournament or match is indistinguishable from a missing one. */
import { and, asc, desc, eq } from 'drizzle-orm';
import type { z } from 'zod';
import {
  EmptyBodySchema,
  MakeScheduleBodySchema,
  PatchMatchBodySchema,
  SaveSetupBodySchema,
  type OrganizerBundle,
  type PeopleList,
  type SessionUser,
  type TournamentList,
} from '@/api/contract';
import { finalRanking } from '@/domain/bracket';
import { bracketOf, tableOf } from '@/domain/bundle';
import { lockedChanges, validateSetup, type Setup } from '@/domain/setup';
import { activePlays } from '@/domain/play';
import type { ID } from '@/domain/types';
import type { Db } from '../db/client';
import { matches, people, referees, tournaments } from '../db/schema';
import { registerRoutes, type Handler, type HandlerCtx } from '../http/app';
import { requireUser } from '../http/guards';
import { errorResponse, json } from '../http/respond';
import { bundleById, loadBundle, loadBundles, type TournamentRow } from './bundle';
import { refreshPairings, replaceSchedule, replaceToken, updateMatch } from './matches';
import { idsAllowed, insertTournament, lockTournament, touch, writeSetup } from './setupRepo';

/** One snapshot for all the queries of a bundle, so it matches its `rev`. */
const SNAPSHOT = { isolationLevel: 'repeatable read', accessMode: 'read only' } as const;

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
 * A response from `change` (an error) is returned instead; it must come before any write.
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

function usedPlayers(list: OrganizerBundle['matches']): Set<ID> {
  const used = new Set<ID>();
  for (const play of list.flatMap((m) => activePlays(m.plays))) {
    for (const key of ['r', 'd', 'passer'] as const) {
      const who = (play as Partial<Record<typeof key, string | null>>)[key];
      if (who) used.add(who);
    }
  }
  return used;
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
          finished:
            finalRanking(
              bracketOf(b),
              tableOf(b),
              b.setup.teams.map((team) => team.id),
            ) !== null,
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
