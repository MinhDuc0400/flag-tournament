/** Tournament rows and their setup: create, lock, bump the revision, replace the setup. */
import { and, eq, inArray, isNotNull, ne, notInArray, sql } from 'drizzle-orm';
import { nanoid } from 'nanoid';
import { defaultSetup, type Setup } from '@/domain/setup';
import { normalizeFlags } from '@/domain/statLevels';
import type { Db } from '../db/client';
import { matches, people, referees, roster, teams, tournaments } from '../db/schema';
import type { TournamentRow } from './bundle';

/** `date` columns in the app are calendar days where the tournament is played. */
const TIME_ZONE = 'Asia/Ho_Chi_Minh';

/** The owner's tournament, row locked until the transaction ends; null for anyone else. */
export async function lockTournament(tx: Db, id: string, ownerId: string): Promise<TournamentRow | null> {
  const [row] = await tx
    .select()
    .from(tournaments)
    .where(and(eq(tournaments.id, id), eq(tournaments.ownerId, ownerId)))
    .for('update');
  return row ?? null;
}

/** Bumps the revision; call it in the same transaction as every write. */
export async function touch(tx: Db, tournamentId: string): Promise<number> {
  const [row] = await tx
    .update(tournaments)
    .set({ rev: sql`${tournaments.rev} + 1`, updatedAt: new Date() })
    .where(eq(tournaments.id, tournamentId))
    .returning({ rev: tournaments.rev });
  if (!row) throw new Error(`tournament ${tournamentId} not found`);
  return row.rev;
}

function configOf({ teams: _teams, referees: _referees, ...rest }: Setup) {
  return { ...rest, stats: normalizeFlags(rest.stats), sport: 'flag-5v5' as const };
}

export async function insertTournament(tx: Db, ownerId: string, now: Date): Promise<TournamentRow> {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: TIME_ZONE }).format(now);
  const setup = defaultSetup(() => nanoid(), today);
  const [row] = await tx
    .insert(tournaments)
    .values({ id: nanoid(), ownerId, config: configOf(setup), viewSlug: nanoid(), rev: 1 })
    .returning();
  if (!row) throw new Error('tournament not inserted');
  await insertChildren(tx, row.id, setup);
  return row;
}

async function insertChildren(tx: Db, tournamentId: string, setup: Setup): Promise<void> {
  if (setup.teams.length > 0) {
    await tx
      .insert(teams)
      .values(setup.teams.map(({ id, name, color }, seed) => ({ id, tournamentId, seed, name, color })));
  }
  const players = setup.teams.flatMap((team) =>
    team.players.map((p, pos) => ({ ...p, teamId: team.id, pos })),
  );
  if (players.length > 0) await tx.insert(roster).values(players);
  if (setup.referees.length > 0) {
    await tx
      .insert(referees)
      .values(setup.referees.map(({ id, name }, pos) => ({ id, tournamentId, name, pos })));
  }
}

const unique = (ids: string[]): boolean => new Set(ids).size === ids.length;

/**
 * Whether every id the client chose is usable: no repeats in the draft, none taken by another
 * tournament, and every `personId` is one of the owner's people.
 */
export async function idsAllowed(
  tx: Db,
  tournamentId: string,
  ownerId: string,
  setup: Setup,
): Promise<boolean> {
  const teamIds = setup.teams.map((team) => team.id);
  const players = setup.teams.flatMap((team) => team.players);
  const playerIds = players.map((p) => p.id);
  const refereeIds = setup.referees.map((r) => r.id);
  if (!unique(teamIds) || !unique(playerIds) || !unique(refereeIds)) return false;

  const takenTeams = await tx
    .select({ id: teams.id })
    .from(teams)
    .where(and(inArray(teams.id, teamIds), ne(teams.tournamentId, tournamentId)));
  const takenPlayers = await tx
    .select({ id: roster.id })
    .from(roster)
    .innerJoin(teams, eq(roster.teamId, teams.id))
    .where(and(inArray(roster.id, playerIds), ne(teams.tournamentId, tournamentId)));
  const takenReferees = await tx
    .select({ id: referees.id })
    .from(referees)
    .where(and(inArray(referees.id, refereeIds), ne(referees.tournamentId, tournamentId)));
  if (takenTeams.length + takenPlayers.length + takenReferees.length > 0) return false;

  const personIds = [...new Set(players.flatMap((p) => (p.personId === null ? [] : [p.personId])))];
  const own = await tx
    .select({ id: people.id })
    .from(people)
    .where(and(inArray(people.id, personIds), eq(people.ownerId, ownerId)));
  return own.length === personIds.length;
}

/**
 * Gives new named players a person, and renames the person of a renamed player. A saved player sent without
 * a `personId` keeps theirs: clients autosave again before they have seen the reply that carried it.
 */
async function syncPeople(tx: Db, ownerId: string, prev: Setup, next: Setup): Promise<Setup> {
  const before = new Map(prev.teams.flatMap((team) => team.players.map((p) => [p.id, p])));
  const created: { id: string; ownerId: string; name: string }[] = [];
  const renamed = new Map<string, string>();
  const nextTeams = next.teams.map((team) => ({
    ...team,
    players: team.players.map((sent) => {
      const old = before.get(sent.id);
      const p = sent.personId === null && old ? { ...sent, personId: old.personId } : sent;
      if (!p.name.trim()) return p;
      if (p.personId === null) {
        const id = nanoid();
        created.push({ id, ownerId, name: p.name });
        return { ...p, personId: id };
      }
      if (old && old.personId === p.personId && old.name !== p.name) renamed.set(p.personId, p.name);
      return p;
    }),
  }));
  if (created.length > 0) await tx.insert(people).values(created);
  for (const [id, name] of renamed) {
    await tx
      .update(people)
      .set({ name })
      .where(and(eq(people.id, id), eq(people.ownerId, ownerId)));
  }
  return { ...next, teams: nextTeams };
}

/** Matches must not keep pointing at teams or referees that were removed. */
async function clearDropped(tx: Db, tournamentId: string, setup: Setup): Promise<void> {
  const teamIds = setup.teams.map((team) => team.id);
  const refereeIds = setup.referees.map((r) => r.id);
  const columns = [
    [matches.homeId, 'homeId', teamIds],
    [matches.awayId, 'awayId', teamIds],
    [matches.refMainId, 'refMainId', refereeIds],
    [matches.refSideId, 'refSideId', refereeIds],
  ] as const;
  for (const [column, key, kept] of columns) {
    await tx
      .update(matches)
      .set({ [key]: null })
      .where(and(eq(matches.tournamentId, tournamentId), isNotNull(column), notInArray(column, [...kept])));
  }
}

/** Replaces the whole setup. `idsAllowed` must have passed. */
export async function writeSetup(tx: Db, row: TournamentRow, prev: Setup, next: Setup): Promise<void> {
  const setup = await syncPeople(tx, row.ownerId, prev, next);
  await tx.delete(teams).where(eq(teams.tournamentId, row.id)); // cascades to the roster
  await tx.delete(referees).where(eq(referees.tournamentId, row.id));
  await insertChildren(tx, row.id, setup);
  await tx
    .update(tournaments)
    .set({ config: configOf(setup) })
    .where(eq(tournaments.id, row.id));
  await clearDropped(tx, row.id, setup);
}
