/** Everything the client and server compute from one tournament's data. */
import { t } from '../i18n/vi';
import { finalRanking, type BracketMatch } from './bracket';
import { activePlays, scoreOf } from './play';
import type { SlotRef } from './schedule';
import type { Setup } from './setup';
import { standings, type Result } from './standings';
import { emptyLine, leaderboards, matchStats, type Board, type StatLine, type StatMatch } from './stats';
import type {
  ClockConfig,
  ID,
  LiveState,
  MatchStatus,
  Play,
  PlayRow,
  Side,
  Stage,
  StatFlags,
  Who,
} from './types';

export interface MatchView {
  id: ID;
  key: string;
  stage: Stage;
  round: number;
  field: 1 | 2;
  ord: number;
  startTime: string;
  home: SlotRef;
  away: SlotRef;
  homeId: ID | null;
  awayId: ID | null;
  refMainId: ID | null;
  refSideId: ID | null;
  status: MatchStatus;
  statsOverride: StatFlags | null;
  clockOverride: ClockConfig | null;
  live: LiveState | null;
  manual: { home: number; away: number } | null;
  plays: PlayRow[];
  lastPushAt: string | null;
}
export interface Bundle {
  id: ID;
  rev: number;
  setup: Setup;
  picks: ID[][];
  matches: MatchView[];
}

export function matchScore(m: MatchView): Record<Side, number> {
  return m.manual ?? scoreOf(activePlays(m.plays));
}

/** Ids of players who have plays or started a match as quarterback: they can no longer be removed. */
export function usedPlayers(matches: Pick<MatchView, 'plays' | 'live'>[]): Set<ID> {
  const used = new Set<ID>();
  for (const play of matches.flatMap((m) => activePlays(m.plays))) {
    for (const key of ['r', 'd', 'passer'] as const) {
      const who = (play as Partial<Record<typeof key, string | null>>)[key];
      if (who) used.add(who);
    }
  }
  for (const m of matches) {
    for (const qb of Object.values(m.live?.startQb ?? {})) {
      if (qb) used.add(qb);
    }
  }
  return used;
}

/** What the scorer started with wins over the match override, which wins over the setup. */
export function effectiveFlags(b: Bundle, m: MatchView): StatFlags {
  return m.live?.stats ?? m.statsOverride ?? b.setup.stats;
}

export function effectiveClock(b: Bundle, m: MatchView): ClockConfig {
  return m.live?.clock ?? m.clockOverride ?? b.setup.clock;
}

/** What a match's plays can be trusted to hold in full. Without it, only TDs name a catcher or a passer. */
export interface Recorded {
  /** Every catch and run. */
  carries: boolean;
  /** Every incompletion, so attempts stand for something. */
  incompletes: boolean;
}

export function recorded(b: Bundle, m: MatchView): Recorded {
  const flags = effectiveFlags(b, m);
  const played = m.manual === null;
  return { carries: played && flags.offense, incompletes: played && flags.incomplete };
}

/** Finished matches whose two teams are both known and still in the tournament. */
function finished(b: Bundle): { match: MatchView; teamIds: [ID, ID] }[] {
  const known = new Set(b.setup.teams.map((team) => team.id));
  return b.matches.flatMap((match) => {
    const { status, homeId, awayId } = match;
    if (status !== 'final' || !homeId || !awayId || !known.has(homeId) || !known.has(awayId)) return [];
    return [{ match, teamIds: [homeId, awayId] as [ID, ID] }];
  });
}

export function tableOf(b: Bundle): ReturnType<typeof standings> {
  const results: Result[] = finished(b)
    .filter(({ match }) => match.stage === 'rr')
    .map(({ match, teamIds: [homeId, awayId] }) => ({ homeId, awayId, ...matchScore(match) }));
  return standings(
    b.setup.teams.map((team) => team.id),
    results,
    b.setup.standingPoints,
    b.picks,
  );
}

export function bracketOf(b: Bundle): BracketMatch[] {
  return b.matches.map((m) => ({
    id: m.id,
    key: m.key,
    stage: m.stage,
    status: m.status,
    home: m.home,
    away: m.away,
    homeId: m.homeId,
    awayId: m.awayId,
    score: m.status === 'final' ? matchScore(m) : null,
  }));
}

export function matchLabel(m: MatchView): string {
  return m.stage === 'rr' ? t.match.label(m.round, m.field) : t.match[m.stage];
}

/** Replaces players who are no longer on a roster with "unknown". */
function withKnownPlayers(p: Play, known: (id: ID) => boolean): Play {
  const keep = <T extends Who>(who: T): T | null =>
    who === null || who === 'out' || who === 'none' || known(who) ? who : null;
  const copy = { ...p };
  if ('r' in copy && copy.type !== 'qb') copy.r = keep(copy.r);
  if ('d' in copy) copy.d = keep(copy.d);
  if ('passer' in copy) copy.passer = keep(copy.passer);
  return copy;
}

export function boardsOf(b: Bundle): Board[] {
  const teamByPlayer = new Map<ID, ID>(
    b.setup.teams.flatMap((team) => team.players.map((p) => [p.id, team.id] as const)),
  );
  const known = (id: ID): boolean => teamByPlayer.has(id);
  const matches: StatMatch[] = finished(b).map(({ match, teamIds }) => ({
    id: match.id,
    label: matchLabel(match),
    teamIds,
    flags: effectiveFlags(b, match),
    manual: match.manual !== null,
    plays: activePlays(match.plays).map((p) => withKnownPlayers(p, known)),
  }));
  return leaderboards(
    matches,
    // Only known players reach the boards.
    (id) => teamByPlayer.get(id) ?? '',
    b.setup.stats,
    b.setup.mvp,
  );
}

export interface PlayerRecord {
  teamId: ID;
  player: Setup['teams'][number]['players'][number];
  total: StatLine;
  /**
   * Catches and runs from the matches that recorded them, completions and attempts from those that also
   * recorded incompletions, so TDs alone do not stand for them.
   */
  offense: Pick<StatLine, 'completions' | 'attempts' | 'catches' | 'runs'>;
  /**
   * Confirmed matches of the player's team. `incomplete`: not all the tournament's stats were recorded.
   */
  matches: { match: MatchView; line: StatLine; incomplete: boolean; recorded: Recorded }[];
}

/** One player's numbers, from the same matches as the boards. Null for a player on no roster. */
export function playerRecord(b: Bundle, playerId: ID): PlayerRecord | null {
  const team = b.setup.teams.find((x) => x.players.some((p) => p.id === playerId));
  const player = team?.players.find((p) => p.id === playerId);
  if (!team || !player) return null;
  const total = emptyLine();
  const offense = { completions: 0, attempts: 0, catches: 0, runs: 0 };
  const matches: PlayerRecord['matches'] = [];
  for (const { match, teamIds } of finished(b)) {
    if (!teamIds.includes(team.id)) continue;
    const line = matchStats(activePlays(match.plays)).get(playerId) ?? emptyLine();
    for (const field of Object.keys(total) as (keyof StatLine)[]) total[field] += line[field];
    const held = recorded(b, match);
    if (held.carries) {
      offense.catches += line.catches;
      offense.runs += line.runs;
    }
    if (held.incompletes) {
      offense.completions += line.completions;
      offense.attempts += line.attempts;
    }
    const flags = effectiveFlags(b, match);
    const incomplete =
      match.manual !== null ||
      (Object.keys(flags) as (keyof StatFlags)[]).some((k) => b.setup.stats[k] && !flags[k]);
    matches.push({ match, line, incomplete, recorded: held });
  }
  return { teamId: team.id, player, total, offense, matches };
}

/** There is a final ranking: what a tournament needs before it can be archived. */
export const isFinished = (b: Bundle): boolean =>
  finalRanking(
    bracketOf(b),
    tableOf(b),
    b.setup.teams.map((team) => team.id),
  ) !== null;
