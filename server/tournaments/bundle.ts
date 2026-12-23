/** Reads tournaments into bundles with a fixed number of queries, however many matches there are. */
import { asc, eq, inArray } from 'drizzle-orm';
import type { MatchView, OrganizerBundle, TournamentState } from '@/api/contract';
import { finalRanking } from '@/domain/bracket';
import { bracketOf, tableOf } from '@/domain/bundle';
import type { Db } from '../db/client';
import { matches, plays, referees, roster, teams, tournaments } from '../db/schema';

/** One snapshot for all the queries of a bundle, so it matches its `rev`. */
export const SNAPSHOT = { isolationLevel: 'repeatable read', accessMode: 'read only' } as const;

export type TournamentRow = typeof tournaments.$inferSelect;
type MatchRow = typeof matches.$inferSelect;
type PlayRecord = typeof plays.$inferSelect;

export const stateOf = (row: TournamentRow): TournamentState =>
  row.deletedAt ? 'deleted' : row.archivedAt ? 'archived' : 'active';

/** Whether there is a final ranking. */
export const isFinished = (bundle: OrganizerBundle): boolean =>
  finalRanking(
    bracketOf(bundle),
    tableOf(bundle),
    bundle.setup.teams.map((team) => team.id),
  ) !== null;

function matchView(row: MatchRow, rows: PlayRecord[]): MatchView {
  return {
    id: row.id,
    key: row.key,
    stage: row.stage,
    round: row.round,
    field: row.field,
    ord: row.ord,
    startTime: row.startTime,
    home: row.home,
    away: row.away,
    homeId: row.homeId,
    awayId: row.awayId,
    refMainId: row.refMainId,
    refSideId: row.refSideId,
    status: row.status,
    statsOverride: row.statsOverride,
    clockOverride: row.clockOverride,
    live: row.live,
    manual: row.manual,
    plays: rows.map(({ id, ord, deleted, data }) => ({ id, ord, deleted, data })),
    lastPushAt: row.lastPushAt?.toISOString() ?? null,
  };
}

function groupBy<T>(rows: T[], key: (row: T) => string): Map<string, T[]> {
  const groups = new Map<string, T[]>();
  for (const row of rows) {
    const group = groups.get(key(row));
    if (group) group.push(row);
    else groups.set(key(row), [row]);
  }
  return groups;
}

export async function loadBundles(db: Db, list: TournamentRow[]): Promise<OrganizerBundle[]> {
  const ids = list.map((row) => row.id);
  const teamRows = await db
    .select()
    .from(teams)
    .where(inArray(teams.tournamentId, ids))
    .orderBy(asc(teams.seed));
  const playerRows = await db
    .select()
    .from(roster)
    .where(
      inArray(
        roster.teamId,
        teamRows.map((row) => row.id),
      ),
    )
    .orderBy(asc(roster.pos));
  const refereeRows = await db
    .select()
    .from(referees)
    .where(inArray(referees.tournamentId, ids))
    .orderBy(asc(referees.pos));
  const matchRows = await db
    .select()
    .from(matches)
    .where(inArray(matches.tournamentId, ids))
    .orderBy(asc(matches.ord), asc(matches.round), asc(matches.field), asc(matches.id));
  const playRows = await db
    .select()
    .from(plays)
    .where(
      inArray(
        plays.matchId,
        matchRows.map((row) => row.id),
      ),
    )
    .orderBy(asc(plays.ord), asc(plays.id));

  const teamsOf = groupBy(teamRows, (row) => row.tournamentId);
  const playersOf = groupBy(playerRows, (row) => row.teamId);
  const refereesOf = groupBy(refereeRows, (row) => row.tournamentId);
  const matchesOf = groupBy(matchRows, (row) => row.tournamentId);
  const playsOf = groupBy(playRows, (row) => row.matchId);

  return list.map((row) => {
    const { sport: _sport, ...config } = row.config;
    const own = matchesOf.get(row.id) ?? [];
    return {
      id: row.id,
      rev: row.rev,
      state: stateOf(row),
      setup: {
        ...config,
        teams: (teamsOf.get(row.id) ?? []).map((team) => ({
          id: team.id,
          name: team.name,
          color: team.color,
          players: (playersOf.get(team.id) ?? []).map(({ id, personId, name, jersey, isQb }) => ({
            id,
            personId,
            name,
            jersey,
            isQb,
          })),
        })),
        referees: (refereesOf.get(row.id) ?? []).map(({ id, name }) => ({ id, name })),
      },
      picks: row.picks,
      matches: own.map((m) => matchView(m, playsOf.get(m.id) ?? [])),
      viewSlug: row.viewSlug,
      tokens: Object.fromEntries(own.map((m) => [m.id, m.scorerToken])),
      held: own.filter((m) => m.writerId !== null).map((m) => m.id),
    };
  });
}

export async function loadBundle(db: Db, row: TournamentRow): Promise<OrganizerBundle> {
  const [bundle] = await loadBundles(db, [row]);
  if (!bundle) throw new Error('bundle not built');
  return bundle;
}

/** The current bundle of a tournament that is known to exist. */
export async function bundleById(db: Db, id: string): Promise<OrganizerBundle> {
  const [row] = await db.select().from(tournaments).where(eq(tournaments.id, id));
  if (!row) throw new Error(`tournament ${id} not found`);
  return loadBundle(db, row);
}
